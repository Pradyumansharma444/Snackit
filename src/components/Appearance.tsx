import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  isReduced,
  watchMotion,
  syncMotion,
  setMotion,
  getMotionMode,
} from '../lib/motion';
import { Sun, Moon, Monitor, Check, ChevronDown, Palette } from 'lucide-react';

const options = [
  { key: 'light', label: 'Light', Icon: Sun },
  { key: 'dark', label: 'Dark', Icon: Moon },
  { key: 'system', label: 'System', Icon: Monitor },
] as const;
type Mode = (typeof options)[number]['key'];
type Tone = Exclude<Mode, 'system'>;
const themeKey = 'snackit.appearance';
const os = matchMedia('(prefers-color-scheme: dark)');
const root = document.documentElement;
const browserBar = document.querySelector<HTMLMetaElement>(
  'meta[name=theme-color]'
)!;
const resolve = (mode: Mode): Tone =>
  mode === 'system' ? (os.matches ? 'dark' : 'light') : mode;
const AppearanceContext = createContext<{
  mode: Mode;
  tone: Tone;
  select: (mode: Mode) => void;
} | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  useEffect(syncMotion, []);
  const [mode, setMode] = useState<Mode>(root.dataset.mode as Mode);
  const [tone, setTone] = useState<Tone>(() => resolve(mode));
  const [transition, setTransition] = useState<Tone | null>(null);
  const timer = useRef<number>(0);
  const clear = useRef<number>(0);
  function apply(next: Mode, animate = false) {
    const target = resolve(next);
    clearTimeout(timer.current);
    clearTimeout(clear.current);
    setMode(next);
    root.dataset.mode = next;
    const commit = () => {
      root.dataset.theme = target;
      browserBar.content = target === 'dark' ? '#151519' : '#ffffff';
      setTone(target);
    };
    if (!animate || target === root.dataset.theme || isReduced()) {
      setTransition(null);
      commit();
      return;
    }
    setTransition(target);
    timer.current = window.setTimeout(commit, 145);
    clear.current = window.setTimeout(() => setTransition(null), 680);
  }
  useEffect(() => {
    function onSystem() {
      if (root.dataset.mode === 'system') apply('system');
    }
    function sync(event: StorageEvent) {
      if (event.key === themeKey || event.key === null)
        apply(options.find((o) => o.key === event.newValue)?.key ?? 'system');
    }
    os.addEventListener('change', onSystem);
    window.addEventListener('storage', sync);
    return () => {
      os.removeEventListener('change', onSystem);
      window.removeEventListener('storage', sync);
      clearTimeout(timer.current);
      clearTimeout(clear.current);
    };
  }, []);
  const select = (value: Mode) => {
    try {
      localStorage.setItem(themeKey, value);
    } catch {}
    apply(value, true);
  };
  return (
    <AppearanceContext.Provider value={{ mode, tone, select }}>
      {children}
      {transition && (
        <div
          key={transition}
          className={'theme-curtain to-' + transition}
          role="status"
        >
          <div className="sky-icon">
            {transition === 'dark' ? <Moon fill="currentColor" /> : <Sun />}
          </div>
          <b>{transition === 'dark' ? 'Dark mode' : 'Light mode'}</b>
        </div>
      )}
    </AppearanceContext.Provider>
  );
}
export function Appearance() {
  const { mode, tone, select } = useContext(AppearanceContext)!;
  const motion = useSyncExternalStore(watchMotion, getMotionMode);
  const minimal = useSyncExternalStore(watchMotion, isReduced);
  const [expanded, open] = useState(true);
  return (
    <section className="panel appearance">
      <button
        className="appearance-label"
        aria-controls="theme-options"
        aria-expanded={expanded}
        onClick={() => open(!expanded)}
      >
        <Palette size={20} />
        Appearance <span>{options.find((o) => o.key === mode)?.label}</span>
        <ChevronDown size={18} />
      </button>
      <div className="theme-options" id="theme-options" inert={!expanded}>
        <div>
          <div
            role="radiogroup"
            aria-label="Appearance"
            className="theme-options-inner"
          >
            {options.map(({ key, label, Icon }) => (
              <label className={'choice choice-' + key} key={key}>
                <input
                  type="radio"
                  name="appearance"
                  checked={mode === key}
                  onChange={() => select(key)}
                />
                <span className="mini-sky" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span className="choice-label">
                  <Icon size={17} />
                  {label}
                  <span>
                    {mode === key && <Check size={12} strokeWidth={3} />}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className="muted">
            {mode === 'system'
              ? 'Following your device’s ' + tone + ' theme.'
              : 'Choose System to follow your device settings.'}
          </p>
          <div className="motion-settings">
            <strong>Animations</strong>
            <div role="group" aria-label="Animations">
              {(['full', 'system', 'reduced'] as const).map((choice) => (
                <button
                  type="button"
                  key={choice}
                  aria-pressed={motion === choice}
                  onClick={() => setMotion(choice)}
                >
                  {choice === 'full'
                    ? 'Full'
                    : choice === 'system'
                      ? 'System'
                      : 'Reduced'}
                </button>
              ))}
            </div>
          </div>
          <p className="muted">
            {minimal
              ? 'Banner autoplay and motion effects are off.'
              : 'Banner autoplay and motion effects are on.'}
          </p>
        </div>
      </div>
    </section>
  );
}
