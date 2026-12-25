const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motionKey = 'snackit.motion';
export type MotionMode = 'system' | 'full' | 'reduced';
function parse(value: string | null): MotionMode {
  return value === 'full' || value === 'reduced' ? value : 'system';
}
let mode: MotionMode = 'system';
try {
  mode = parse(localStorage.getItem(motionKey));
} catch {}
export const getMotionMode = () => mode;
const listeners = new Set<() => void>();
export function watchMotion(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function isReduced() {
  return mode === 'reduced' || (mode === 'system' && systemMotion.matches);
}
function applyMotion() {
  document.documentElement.dataset.motion = isReduced() ? 'reduced' : 'full';
  listeners.forEach((fn) => fn());
}
applyMotion();
export function syncMotion() {
  function sync(event: StorageEvent) {
    if (event.key !== motionKey && event.key !== null) return;
    mode = parse(event.newValue);
    applyMotion();
  }
  systemMotion.addEventListener('change', applyMotion);
  window.addEventListener('storage', sync);
  return () => {
    systemMotion.removeEventListener('change', applyMotion);
    window.removeEventListener('storage', sync);
  };
}
export function setMotion(next: MotionMode) {
  mode = next;
  try {
    localStorage.setItem(motionKey, mode);
  } catch {}
  applyMotion();
}

export function smoothScroll(): ScrollBehavior {
  return isReduced() ? 'instant' : 'smooth';
}

const tabs = ['home', 'menu', 'saved', 'visits', 'profile'];
export function pageDirection(from: string, to: string, back: boolean) {
  const left = tabs.indexOf(from),
    right = tabs.indexOf(to);
  const reverse = left >= 0 && right >= 0 ? right < left : back;
  return reverse ? 'back' : 'forward';
}

// Smooth discrete desktop wheel steps only. Touch, trackpad gestures, zoom,
// nested controls and the user's reduced-motion setting stay native.
export function easeWheelSteps() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let frame = 0,
    target = 0;
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function wheel(e: WheelEvent) {
    const amount = e.deltaY;
    const pixels = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL;
    const step =
      pixels && amount !== 0 && (amount % 100 === 0 || amount % 120 === 0);
    if (
      !step ||
      isReduced() ||
      !e.cancelable ||
      e.defaultPrevented ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.altKey ||
      e.deltaX ||
      !(e.target instanceof Element) ||
      e.target.closest(
        'input,textarea,select,[contenteditable],dialog,.overflow-y-auto'
      ) ||
      document.querySelector('dialog[open]')
    )
      return stop();

    const start = window.scrollY;
    const previous =
      frame && Math.sign(target - start) === Math.sign(amount) ? target : start;
    const max = Math.max(
      0,
      document.documentElement.scrollHeight - innerHeight
    );
    stop();
    target = Math.max(0, Math.min(previous + amount, max));
    if (target === start) return;
    e.preventDefault();
    const time = performance.now();
    function tick(now: number) {
      const elapsed = Math.min(1, Math.max(0, (now - time) / 165));
      window.scrollTo({
        top: start + (target - start) * (1 - (1 - elapsed) ** 3),
        behavior: 'instant',
      });
      frame = elapsed < 1 ? requestAnimationFrame(tick) : 0;
    }
    frame = requestAnimationFrame(tick);
  }
  window.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('pointerdown', stop, true);
  window.addEventListener('keydown', stop, true);
  return () => {
    stop();
    window.removeEventListener('wheel', wheel);
    window.removeEventListener('pointerdown', stop, true);
    window.removeEventListener('keydown', stop, true);
  };
}
