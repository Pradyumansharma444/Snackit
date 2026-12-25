import { Choice } from './Choice';
import { useState, useEffect, useRef, FormEvent } from 'react';
import { ArrowRight, Smartphone } from 'lucide-react';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  initializeRecaptchaConfig,
  signInWithPhoneNumber,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { auth, googleAuthProvider, localPreview } from '../lib/firebase';
import { Sheet } from './Shell';
import { post, api, ApiError, sessionKey, waitForAuth } from '../lib/api';
import { Identity, Location } from '../model';
import { PartnerForm } from './PartnerForm';

const cooldownKey = 'snackit.smsRetryAt';
function remainingCooldown() {
  try {
    const ms = Number(localStorage.getItem(cooldownKey)) - Date.now();
    return ms > 0 && ms <= 30000 ? Math.ceil(ms / 1000) : 0;
  } catch {
    return 0;
  }
}
type Result = (s: Identity) => void;
const errors: Record<string, string> = {
  'auth/popup-closed-by-user': 'Sign-in cancelled. You can try again.',
  'auth/popup-blocked': 'Allow pop-ups to sign in with Google.',
  'auth/invalid-verification-code':
    'That code didn’t match. Check the SMS and try again.',
  'auth/invalid-phone-number': 'Enter a valid mobile number.',
  'auth/quota-exceeded': 'SMS is unavailable right now. Try Google sign-in.',
  'auth/argument-error':
    'Phone verification is unavailable. Refresh or use Google sign-in.',
  'auth/recaptcha-not-enabled':
    'Phone verification is unavailable. Please use Google sign-in.',
  'auth/invalid-recaptcha-token':
    'This request couldn’t be verified. Try again later or use Google.',
  'auth/captcha-check-failed':
    'Phone verification failed. Refresh and try again.',
  'auth/invalid-app-credential':
    'Phone verification failed. Use the authorized HTTPS site or try Google.',
  'auth/invalid-app-verifier':
    'Couldn’t verify this browser. Refresh the page or use Google.',
  'auth/billing-not-enabled': 'SMS sign-in is unavailable. Try Google instead.',
  'auth/code-expired': 'Your code expired. Request a new one.',
  'auth/too-many-requests':
    'Too many attempts. Wait a while before trying again.',
  'auth/unauthorized-domain': 'Sign-in isn’t configured for this website yet.',
  'auth/operation-not-allowed': 'This sign-in method isn’t available yet.',
  'auth/network-request-failed':
    'Check your internet connection and try again.',
};
export function ProfileForm({
  identity,
  done,
}: {
  identity: Identity;
  done: Result;
}) {
  const [busy, set] = useState(false),
    [error, fail] = useState('');
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    set(true);
    fail('');
    try {
      done(await post('auth/customer-onboarding', data));
    } catch (err) {
      fail((err as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <form className="form" onSubmit={save}>
      <label>
        Full name
        <input
          name="name"
          autoComplete="name"
          minLength={2}
          required
          defaultValue={
            identity.user.name === 'Snackit User' ? '' : identity.user.name
          }
        />
      </label>
      <div className="duo">
        <label>
          Age
          <input
            name="age"
            type="number"
            inputMode="numeric"
            min={12}
            max={110}
            defaultValue={identity.user.age ?? ''}
            required
          />
        </label>
        <label>
          Budget (₹)
          <input
            name="preferredBudgetMax"
            max={100000}
            min={1}
            type="number"
            inputMode="numeric"
            defaultValue={identity.customerProfile?.preferredBudgetMax || 150}
            required
          />
        </label>
      </div>
      <label>
        Food preference
        <Choice
          name="dietaryPreference"
          defaultValue={identity.customerProfile?.dietaryPreference}
        >
          <option value="all">All food</option>
          <option value="veg">Veg</option>
          <option value="non_veg">Non-veg</option>
          <option value="pure_veg">Pure veg stalls only</option>
        </Choice>
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="solid">
        {busy
          ? 'Saving…'
          : identity.user.onboardingCompleted
            ? 'Save changes'
            : 'Start exploring'}
        <ArrowRight size={18} />
      </button>
    </form>
  );
}
export default function Auth({
  identity,
  partner,
  place,
  complete,
  close,
}: {
  identity: Identity | null;
  partner: boolean;
  place: Location;
  complete: Result;
  close: () => void;
}) {
  const [user, select] = useState<User | null>(
    identity ? auth.currentUser : null
  );
  const [customer, setup] = useState<Identity | null>(
    identity?.user.role === 'customer' &&
      !identity.user.onboardingCompleted &&
      !partner
      ? identity
      : null
  );
  const [ready, availability] = useState<'checking' | 'available' | 'offline'>(
    identity ? 'available' : 'checking'
  );
  const [retry, recheck] = useState(0);
  const [verified, remember] = useState<User | null>(null);
  const localApp = ['http://localhost:3001', 'http://127.0.0.1:3001'].includes(
    window.location.origin
  );
  useEffect(() => {
    if (identity) return;
    let live = true;
    availability('checking');
    api('auth/ready', { signal: AbortSignal.timeout(6000) }, false)
      .then((result) => {
        if (live) availability(result.ready === true ? 'available' : 'offline');
      })
      .catch(() => {
        if (live) availability('offline');
      });
    return () => {
      live = false;
    };
  }, [identity, retry]);
  const [mobile, showMobile] = useState(false);
  const [phone, number] = useState(''),
    [code, pin] = useState(''),
    [otp, sent] = useState<ConfirmationResult | null>(null);
  const [busy, set] = useState(false),
    [error, fail] = useState(''),
    [seconds, tick] = useState(remainingCooldown);
  // Only Firebase's isolated local emulator needs the mock v2 verifier.
  const previewVerifier = useRef<RecaptchaVerifier | null>(null);
  useEffect(() => {
    if (mobile && !localPreview) {
      void initializeRecaptchaConfig(auth).catch(() => {
        // The SDK retries initialization on submit. No interactive fallback.
      });
    }
  }, [mobile]);
  const [googlePending, setGooglePending] = useState(false);
  const googleAttempt = useRef<AbortController | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      googleAttempt.current?.abort();
      previewVerifier.current?.clear();
      if (!identity && auth.currentUser && !localStorage.getItem(sessionKey))
        void auth.signOut().catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (seconds) {
      const t = setTimeout(() => tick(remainingCooldown()), 1000);
      return () => clearTimeout(t);
    }
  }, [seconds]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    set(true);
    fail('');
    try {
      await fn();
    } catch (e: any) {
      fail(
        e.name === 'TimeoutError'
          ? 'The connection timed out. Please try again.'
          : e instanceof ApiError
            ? e.message
            : errors[e.code] ||
              (e.code
                ? 'Sign-in is unavailable. Check your connection or try another method.'
                : e.message)
      );
    } finally {
      set(false);
      setGooglePending(false);
    }
  }
  async function finish(account: User) {
    if (!active.current) {
      if (
        !identity &&
        auth.currentUser === account &&
        !localStorage.getItem(sessionKey)
      )
        void auth.signOut().catch(() => {});
      return;
    }
    remember(account);
    if (partner) {
      try {
        const existing: Identity = await api('auth/session');
        if (existing?.user.role !== 'customer') {
          if (active.current) complete(existing);
          return;
        }
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'REGISTRATION_REQUIRED'))
          throw e;
      }
      if (active.current) select(account);
      return;
    }
    const result: Identity = await post('auth/register', { role: 'customer' });
    if (!active.current) return;
    if (result.user.role === 'customer' && !result.user.onboardingCompleted)
      setup(result);
    else complete(result);
  }
  async function googleLogin() {
    const attempt = new AbortController();
    googleAttempt.current = attempt;
    setGooglePending(true);
    const timer = setTimeout(() => attempt.abort('timeout'), 60000);
    try {
      const task = signInWithPopup(auth, googleAuthProvider);
      // Firebase can finish after the user has dismissed the popup flow.
      // Never register that late result with Snackit.
      void task
        .then(({ user }) => {
          if (
            attempt.signal.aborted &&
            googleAttempt.current === attempt &&
            auth.currentUser === user &&
            !localStorage.getItem(sessionKey)
          ) {
            return auth.signOut();
          }
        })
        .catch(() => {});
      const result = await waitForAuth(task, attempt.signal);
      if (attempt.signal.aborted || !active.current) return;
      clearTimeout(timer);
      googleAttempt.current = null;
      await finish(result.user);
    } catch (error) {
      if (!attempt.signal.aborted) throw error;
      throw new Error(
        attempt.signal.reason === 'timeout'
          ? 'Google sign-in timed out. Close the popup and try again.'
          : 'Sign-in cancelled. Close any remaining Google window before retrying.'
      );
    } finally {
      clearTimeout(timer);
    }
  }
  async function send() {
    if (remainingCooldown() > 0) {
      tick(remainingCooldown());
      return;
    }
    if (localPreview && !previewVerifier.current) {
      previewVerifier.current = new RecaptchaVerifier(
        auth,
        'preview-verifier',
        { size: 'invisible' }
      );
    }
    const confirmation = await waitForAuth(
      localPreview && previewVerifier.current
        ? signInWithPhoneNumber(auth, '+91' + phone, previewVerifier.current)
        : signInWithPhoneNumber(auth, '+91' + phone),
      AbortSignal.timeout(25000),
      'Phone verification timed out. Check your connection or try Google.'
    );
    try {
      localStorage.setItem(cooldownKey, String(Date.now() + 30000));
    } catch {}
    if (!active.current) return;
    sent(confirmation);
    tick(30);
    pin('');
  }
  const title = customer
    ? 'A little about you'
    : partner
      ? 'Partner with Snackit'
      : verified
        ? 'Finish signing in'
        : otp
          ? 'Check your messages'
          : 'Log in or sign up';
  return (
    <Sheet
      title={title}
      close={close}
      onboarding={
        !!(partner && user && (!identity || identity.user.role === 'customer'))
      }
    >
      {identity && partner && identity.user.role !== 'customer' ? (
        <button className="solid wide" onClick={() => complete(identity)}>
          Go to dashboard
        </button>
      ) : customer ? (
        <ProfileForm
          identity={customer}
          done={(result) => {
            if (active.current) complete(result);
          }}
        />
      ) : partner && user ? (
        <PartnerForm
          place={place}
          user={user}
          complete={(result) => {
            if (active.current) complete(result);
          }}
        />
      ) : (
        <>
          <div className="auth-banner">
            <img src="/food/vada.webp" alt="" />
            <strong>
              {partner
                ? 'Put your stall on the map.'
                : 'Your favourite stalls, in one place.'}
            </strong>
          </div>
          {ready === 'checking' ? (
            <p role="status" className="muted">
              Checking sign-in availability…
            </p>
          ) : ready === 'offline' ? (
            <div className="stack">
              <p role="alert">
                {localApp
                  ? 'Live sign-in is unavailable. Check the database and Firebase Admin setup with npm run check:backend. No SMS was sent.'
                  : 'Sign-in is temporarily unavailable. No code was sent. You can still browse menus.'}
              </p>
              {localApp && (
                <>
                  <a
                    className="solid wide"
                    href="http://127.0.0.1:3100/profile"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open test login
                  </a>
                  <small className="muted">
                    Separate local preview. Use a generated test account only.
                    No real SMS or saved account data.
                  </small>
                </>
              )}
              <button
                className={localApp ? 'outline wide' : 'solid wide'}
                onClick={() => recheck((n) => n + 1)}
              >
                {localApp ? 'Retry live sign-in' : 'Try again'}
              </button>
              <button className="outline wide" onClick={close}>
                Continue browsing
              </button>
            </div>
          ) : verified ? (
            <div className="stack">
              {!error && (
                <p role="status" className="muted">
                  Connecting to your Snackit account…
                </p>
              )}
              {error && <p role="alert">{error}</p>}
              {error && (
                <button
                  disabled={busy}
                  className="solid wide"
                  onClick={() => run(() => finish(verified))}
                >
                  Try again
                </button>
              )}
              <button
                disabled={busy}
                className="outline wide"
                onClick={() =>
                  run(async () => {
                    await waitForAuth(
                      auth.signOut(),
                      AbortSignal.timeout(6000)
                    );
                    remember(null);
                    showMobile(false);
                    sent(null);
                    pin('');
                  })
                }
              >
                Use another account
              </button>
            </div>
          ) : (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!mobile || busy || (!otp && seconds > 0)) return;
                run(
                  otp
                    ? async () =>
                        finish(
                          (
                            await waitForAuth(
                              otp.confirm(code),
                              AbortSignal.timeout(15000),
                              'Code verification timed out. Try again or request a new code.'
                            )
                          ).user
                        )
                    : send
                );
              }}
            >
              {localPreview && (
                <small>
                  Test login only. Choose Google and generate a test account. No
                  real SMS will be sent.
                </small>
              )}
              {!mobile && (
                <>
                  <button
                    type="button"
                    className="solid"
                    disabled={busy}
                    onClick={() => run(googleLogin)}
                  >
                    <b className="google-g" aria-hidden="true">
                      G
                    </b>
                    {googlePending
                      ? 'Complete sign-in in the Google window…'
                      : 'Continue with Google'}
                  </button>
                  {googlePending && (
                    <button
                      type="button"
                      className="accent"
                      onClick={() => googleAttempt.current?.abort()}
                    >
                      Cancel sign-in
                    </button>
                  )}
                  {!googlePending && (
                    <>
                      <div className="divider">or</div>
                      <button
                        type="button"
                        className="outline"
                        disabled={busy}
                        onClick={() => {
                          fail('');
                          showMobile(true);
                        }}
                      >
                        <Smartphone size={18} />
                        Continue with mobile OTP
                      </button>
                    </>
                  )}
                  {error && <p role="alert">{error}</p>}
                </>
              )}
              {mobile && (
                <>
                  {otp ? (
                    <>
                      <p>
                        Enter the six-digit code sent to <b>+91 {phone}</b>.
                      </p>
                      <label>
                        Verification code
                        <input
                          autoFocus
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          required
                          maxLength={6}
                          disabled={busy}
                          value={code}
                          onChange={(e) =>
                            pin(e.target.value.replace(/\D/g, ''))
                          }
                        />
                      </label>
                      <div className="duo">
                        <button
                          className="accent"
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            sent(null);
                            fail('');
                          }}
                        >
                          Change number
                        </button>
                        <button
                          type="button"
                          disabled={seconds > 0 || busy}
                          onClick={() => run(send)}
                        >
                          {seconds
                            ? 'Resend in ' + seconds + 's'
                            : 'Resend code'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <label>
                        Mobile number
                        <div className="mobile-input">
                          <span>+91</span>
                          <input
                            type="tel"
                            autoFocus
                            autoComplete="tel-national"
                            inputMode="numeric"
                            pattern="[6-9][0-9]{9}"
                            placeholder="10-digit mobile number"
                            aria-label="Mobile number"
                            required
                            maxLength={10}
                            disabled={busy}
                            value={phone}
                            onChange={(e) =>
                              number(e.target.value.replace(/\D/g, ''))
                            }
                          />
                        </div>
                      </label>
                    </>
                  )}
                  {error && <p role="alert">{error}</p>}
                  <button
                    className="solid"
                    disabled={busy || (!otp && seconds > 0)}
                  >
                    {busy && !googlePending
                      ? otp
                        ? 'Verifying code…'
                        : 'Requesting code…'
                      : otp
                        ? 'Verify code'
                        : seconds
                          ? 'Send again in ' + seconds + 's'
                          : 'Send OTP'}
                    <ArrowRight size={17} />
                  </button>
                  <button
                    type="button"
                    className="accent"
                    disabled={busy}
                    onClick={() => {
                      previewVerifier.current?.clear();
                      previewVerifier.current = null;
                      fail('');
                      sent(null);
                      pin('');
                      showMobile(false);
                    }}
                  >
                    Back to sign-in options
                  </button>
                </>
              )}
              <small className="muted">
                By continuing you agree to the{' '}
                <a
                  className="accent"
                  href="/terms"
                  target="_blank"
                  rel="noreferrer"
                >
                  terms
                </a>{' '}
                and{' '}
                <a
                  className="accent"
                  href="/privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  privacy policy
                </a>
                .
                {mobile &&
                  ' For phone sign-in, Google receives your number for verification and abuse prevention. SMS fees may apply.'}
              </small>
            </form>
          )}
          {localPreview && mobile && <div id="preview-verifier" />}
        </>
      )}
    </Sheet>
  );
}
