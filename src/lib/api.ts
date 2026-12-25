export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message);
  }
}
export const sessionKey = 'snackit.signedIn';
export const sessionEnded = 'snackit:session-ended';
// Firebase SDK promises don't accept fetch's AbortSignal. Bound the wait before
// the caller can dispatch an API request or advance to the next sign-in step.
export function waitForAuth<T>(
  task: Promise<T>,
  signal: AbortSignal,
  message = 'Sign-in timed out. Please try again.'
): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error(message));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    task
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop));
  });
}
function endSession() {
  if (localStorage.getItem(sessionKey))
    window.dispatchEvent(new Event(sessionEnded));
}
export async function api(
  path: string,
  options: RequestInit = {},
  authenticated = true
) {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type', 'application/json');
  const response = await (authenticated ? authorizedFetch : fetch)(
    '/api/' + path,
    {
      ...options,
      headers,
      signal:
        options.signal ??
        AbortSignal.timeout(path.startsWith('auth/') ? 12000 : 20000),
    }
  );
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    if (response.status === 401)
      throw new ApiError(401, 'Please sign in again.', data?.code);
    if (response.status >= 500 || !data)
      throw new Error(
        'Snackit is temporarily unavailable. Please try again later.'
      );
    throw new ApiError(
      response.status,
      data.message || data.error || 'Please try again.',
      data.code
    );
  }
  return data;
}
export function post(path: string, body: unknown) {
  return api(path, { method: 'POST', body: JSON.stringify(body) });
}
export async function logout() {
  localStorage.removeItem(sessionKey);
  const { auth } = await import('./firebase');
  await waitForAuth(auth.signOut(), AbortSignal.timeout(6000));
}
export function gps(): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext)
      return reject(new Error('Location needs HTTPS or localhost.'));
    if (!navigator.geolocation)
      return reject(new Error('Location is unavailable in this browser.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      (err) =>
        reject(
          new Error(
            err.code === 1
              ? 'Location is blocked. Allow location in site settings and turn on device location.'
              : err.code === 3
                ? 'Location timed out. Check your signal and try again.'
                : 'No location signal. Turn on device location and try again.'
          )
        ),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}
export async function authorizedFetch(path: string, options: RequestInit = {}) {
  const signal = options.signal ?? AbortSignal.timeout(20000);
  const { auth } = await waitForAuth(import('./firebase'), signal);
  await waitForAuth(auth.authStateReady(), signal);
  if (!path.startsWith('/api/'))
    throw new Error('Only local API requests are supported.');
  if (!auth.currentUser) {
    endSession();
    throw new ApiError(401, 'Please log in again.');
  }
  const user = auth.currentUser;
  const headers = new Headers(options.headers);
  try {
    headers.set(
      'Authorization',
      'Bearer ' + (await waitForAuth(user.getIdToken(), signal))
    );
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (
      [
        'auth/user-disabled',
        'auth/user-token-expired',
        'auth/invalid-user-token',
      ].includes(code ?? '')
    ) {
      if (auth.currentUser === user) endSession();
      throw new ApiError(401, 'Please sign in again.');
    }
    throw new Error(
      'Couldn’t verify your account. Check your connection and try again.'
    );
  }
  if (auth.currentUser !== user)
    throw new ApiError(401, 'Your account changed. Please try again.');
  const response = await fetch(path, {
    ...options,
    headers,
    redirect: 'error',
    signal,
  });
  if (response.status === 401 || response.status === 403) {
    const body = await response
      .clone()
      .json()
      .catch(() => null);
    if (
      auth.currentUser === user &&
      (response.status === 401 ||
        body?.code === 'ACCOUNT_DISABLED' ||
        body?.code === 'SIGN_IN_REQUIRED')
    )
      endSession();
  }
  return response;
}
