import { ReactNode, useRef, useState, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Check,
  MapPin,
  LocateFixed,
  Search,
  UserRound,
  Heart,
  LayoutGrid,
  History,
  Download,
  Store,
  Headphones,
  LogOut,
  X,
  Menu,
  Info,
  SquareUserRound,
  Palette,
} from 'lucide-react';
import { Actions, locations, Location } from '../model';
import { MobileNavigation } from './MobileNavigation';
import { isReduced, watchMotion } from '../lib/motion';
import { gps } from '../lib/api';

export function Sheet({
  title,
  children,
  close,
  immersive = false,
  onboarding = false,
}: {
  title: string;
  children: ReactNode;
  immersive?: boolean;
  onboarding?: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<number | null>(null);
  function dismiss() {
    const d = dialog.current;
    if (!d || d.dataset.closing) return;
    if (isReduced() || !d.animate) {
      close();
      return;
    }
    d.dataset.closing = 'true';
    const mobile = matchMedia('(max-width:760px)').matches;
    const exit = d.animate(
      [
        { transform: getComputedStyle(d).transform, opacity: 1 },
        {
          transform: mobile
            ? 'translateY(100%)'
            : 'translateY(10px) scale(.97)',
          opacity: mobile ? 0.7 : 0,
        },
      ],
      {
        duration: mobile ? 190 : 130,
        easing: 'cubic-bezier(.4,0,.8,.5)',
        fill: 'forwards',
      }
    );
    exit.onfinish = () => {
      if (d.open) close();
    };
  }
  function release(e: React.PointerEvent, cancelled = false) {
    const d = dialog.current;
    if (!d || drag.current === null) return;
    const amount = e.clientY - drag.current;
    drag.current = null;
    if (!cancelled && amount > Math.min(88, d.offsetHeight * 0.25))
      return dismiss();
    const transform = d.style.transform;
    d.style.removeProperty('transform');
    if (transform && !isReduced() && d.animate)
      d.animate([{ transform }, { transform: 'none' }], {
        duration: 210,
        easing: 'ease-out',
      });
  }
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    d.querySelector<HTMLElement>('.partner-heading h3')?.focus({
      preventScroll: true,
    });
    return () => d.close();
  }, []);
  return (
    <dialog
      className={
        immersive
          ? 'sheet sn-immersive'
          : onboarding
            ? 'sheet partner-screen'
            : 'sheet'
      }
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss();
      }}
    >
      <div>
        <div
          className="sheet-grip"
          aria-hidden="true"
          onPointerDown={(e) => {
            drag.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current === null || !dialog.current || isReduced()) return;
            dialog.current.style.transform =
              'translateY(' + Math.max(0, e.clientY - drag.current) + 'px)';
          }}
          onPointerUp={(e) => release(e)}
          onPointerCancel={(e) => release(e, true)}
        />
        <header>
          {onboarding && <img src="/mark.svg" width="34" height="34" alt="" />}
          <h2>{title}</h2>
          <button className="round" onClick={dismiss} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Empty({
  title,
  note,
  action,
  onClick,
}: {
  title: string;
  note: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className="empty">
      <img src="/mark.svg" alt="" />
      <h2>{title}</h2>
      <p>{note}</p>
      <button className="solid" onClick={onClick}>
        {action}
        <ArrowRight size={17} />
      </button>
    </div>
  );
}
export function Back({ a, title }: { a: Actions; title: string }) {
  return (
    <div className="back">
      <button className="round" aria-label="Go back" onClick={a.back}>
        <ArrowLeft size={20} />
      </button>
      <h1>{title}</h1>
    </div>
  );
}
export function Logo({ a }: { a: Actions }) {
  return (
    <button
      aria-label="Snackit home"
      className="logo"
      onClick={() => a.go('/home')}
    >
      <img src="/mark.svg" alt="" />
      snackit
    </button>
  );
}
function LocationSheet({
  a,
  choose,
  close,
}: {
  a: Actions;
  choose: (l: Location) => void;
  close: () => void;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [term, setTerm] = useState('');
  async function detect() {
    setBusy(true);
    setError('');
    try {
      const c = await gps();
      choose({
        area: 'Current location',
        label: 'Using your device GPS',
        lat: c.latitude,
        lng: c.longitude,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const list = locations.filter((l) =>
    (l.area + ' ' + l.label).toLowerCase().includes(term.trim().toLowerCase())
  );
  return (
    <Sheet title="Choose your location" close={close}>
      <div className="searchfield">
        <Search />
        <input
          placeholder="Search Mumbai areas"
          aria-label="Search locations"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </div>
      <button className="rowlink accent" disabled={busy} onClick={detect}>
        <LocateFixed />
        {busy ? 'Finding you…' : 'Use current location'}
      </button>
      {error && <p role="alert">{error}</p>}
      {list.map((l) => (
        <button key={l.area} className="rowlink" onClick={() => choose(l)}>
          <MapPin />
          <span>
            {l.area}
            <small>{l.label}</small>
          </span>
          {l.area === a.location.area && <Check className="accent" />}
        </button>
      ))}
      {!list.length && (
        <p className="muted">No area found. Try your current location.</p>
      )}
    </Sheet>
  );
}
function Install({ close }: { close: () => void }) {
  return (
    <Sheet title="Install Snackit" close={close}>
      <div className="prose">
        <p>
          Open Snackit from your home screen. Live menus and account features
          need an internet connection.
        </p>
        <h3>Android or desktop</h3>
        <p>
          Open Snackit in Chrome, open the browser menu and choose “Install app”
          or “Add to Home screen”.
        </p>
        <h3>iPhone or iPad</h3>
        <p>In Safari, tap Share, then “Add to Home Screen”.</p>
        {!window.isSecureContext && (
          <p role="alert">Installation needs a secure HTTPS connection.</p>
        )}
      </div>
    </Sheet>
  );
}
const terms = [
  'dishes, stalls or areas',
  '“vada pav”',
  '“cutting chai”',
  '“masala dosa”',
];
function SearchHint() {
  const [i, select] = useState(0);
  useEffect(() => {
    let id: number;
    function sync() {
      clearInterval(id);
      if (!document.hidden && !isReduced())
        id = window.setInterval(
          () => select((v) => (v + 1) % terms.length),
          4300
        );
    }
    sync();
    const unsubscribe = watchMotion(sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearInterval(id);
      unsubscribe();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return (
    <span aria-hidden="true">
      Search for <b key={i}>{terms[i]}</b>
    </span>
  );
}
export function Shell({
  a,
  page,
  children,
  choose,
  signOut,
  retry,
  pending,
}: {
  a: Actions;
  page: string;
  children: ReactNode;
  choose: (l: Location) => void;
  signOut: () => void;
  retry: () => void;
  pending: boolean;
}) {
  const [modal, open] = useState(''),
    [installer, setInstaller] = useState<any>(null);
  const [installed, setInstalled] = useState(
    matchMedia('(display-mode: standalone)').matches
  );
  const close = () => open('');
  useEffect(() => {
    const capture = (e: Event) => {
      e.preventDefault();
      setInstaller(e);
    };
    const done = () => {
      setInstalled(true);
      setInstaller(null);
    };
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !document.querySelector('dialog[open]') &&
        !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      ) {
        e.preventDefault();
        a.go('/search');
      }
    };
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', done);
    window.addEventListener('keydown', shortcut);
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', done);
      window.removeEventListener('keydown', shortcut);
    };
  }, [a.go]);
  const install = async () => {
    if (installer) {
      close();
      await installer.prompt();
      setInstaller(null);
    } else open('install');
  };
  const nav = (path: string) => {
    close();
    a.go(path);
  };
  const user = a.identity?.user;
  const links = [
    ['menu', 'Explore', LayoutGrid],
    ['saved', 'Saved', Heart],
    ['visits', 'Visits', History],
    ['profile', 'Account', UserRound],
  ] as const;
  return (
    <>
      <header className={'top ' + (page === 'search' ? 'is-search' : '')}>
        <div className="wrap">
          <Logo a={a} />
          <button className="where" onClick={() => open('location')}>
            <MapPin size={22} className="pin" />
            <span>
              <strong>
                {a.location.area}
                <ChevronDown size={16} strokeWidth={3} />
              </strong>
              <small>{a.location.label}</small>
            </span>
          </button>
          <button
            className="lookup"
            aria-label="Search dishes, stalls or areas"
            onClick={() =>
              page === 'search'
                ? document
                    .querySelector<HTMLInputElement>('.discover input')
                    ?.focus()
                : a.go('/search')
            }
          >
            <Search size={21} />
            <SearchHint />
            <kbd>/</kbd>
          </button>
          <button className="saved-link" onClick={() => a.go('/saved')}>
            <Heart size={21} /> Saved
          </button>
          <button
            className="user-btn"
            onClick={() => (user ? open('menu') : a.login())}
          >
            <UserRound size={19} />
            {user ? user.name.split(' ')[0] : 'Log in'}
          </button>
          <button
            className="mobile-menu round"
            aria-label="Account menu"
            onClick={() => open('menu')}
          >
            <Menu />
          </button>
        </div>
      </header>
      <main>
        {a.sample && (
          <div className="status" role="status">
            <Info size={14} />
            {pending
              ? 'Sample menus · Connecting…'
              : 'Sample menus · Live data unavailable'}
            {!pending && <button onClick={retry}>Retry</button>}
          </div>
        )}
        {children}
      </main>
      <footer className="site-foot">
        <div className="wrap">
          <div>
            <Logo a={a} />
            <p>Find your next bite in Mumbai.</p>
            {!installed && (
              <button className="outline" onClick={install}>
                <Download size={17} /> Install app
              </button>
            )}
          </div>
          {[
            [
              ['Explore', 'menu'],
              ['Saved stalls', 'saved'],
              ['My visits', 'visits'],
              ['Help', 'help'],
            ],
            [
              ['About us', 'about'],
              ['Team', 'team'],
              ['Locations', 'locations'],
              ['Partner with us', 'partner-onboarding'],
            ],
            [
              ['How it works', 'how-it-works'],
              ['Pricing', 'pricing'],
              ['FAQs', 'faq'],
              ['Contact', 'contact'],
            ],
            [
              ['My account', 'profile'],
              ['Privacy', 'privacy'],
              ['Terms', 'terms'],
            ],
          ].map((group, i) => (
            <div key={i}>
              {group.map(([text, path]) => (
                <button key={path} onClick={() => nav('/' + path)}>
                  {text}
                </button>
              ))}
            </div>
          ))}
        </div>
      </footer>
      <MobileNavigation page={page} navigate={nav} />
      {modal === 'location' && (
        <LocationSheet
          a={a}
          close={close}
          choose={(l) => {
            choose(l);
            close();
          }}
        />
      )}
      {modal === 'install' && <Install close={close} />}
      {modal === 'menu' && (
        <Sheet
          title={user ? 'Hi, ' + user.name.split(' ')[0] : 'Your Snackit'}
          close={close}
        >
          {!user && (
            <button
              className="solid wide"
              onClick={() => {
                close();
                a.login();
              }}
            >
              Log in or sign up <ArrowRight size={18} />
            </button>
          )}
          <button className="rowlink" onClick={() => nav('/profile')}>
            <Palette />
            Appearance
            <ChevronRight />
          </button>
          {links.map(([p, label, Icon]) => (
            <button className="rowlink" key={p} onClick={() => nav('/' + p)}>
              <Icon />
              {label}
              <ChevronRight />
            </button>
          ))}
          {user && user.role !== 'customer' ? (
            <button className="rowlink" onClick={() => nav('/' + user.role)}>
              <SquareUserRound />
              Dashboard
            </button>
          ) : (
            <button
              className="rowlink"
              onClick={() => nav('/partner-onboarding')}
            >
              <Store />
              Partner with us
              <ChevronRight />
            </button>
          )}
          <button className="rowlink" onClick={() => nav('/help')}>
            <Headphones />
            Help & feedback
            <ChevronRight />
          </button>
          {!installed && (
            <button className="rowlink" onClick={install}>
              <Download />
              Install app
              <ChevronRight />
            </button>
          )}
          {user && (
            <button
              className="rowlink accent"
              onClick={() => {
                close();
                signOut();
              }}
            >
              <LogOut />
              Log out
            </button>
          )}
        </Sheet>
      )}
    </>
  );
}
