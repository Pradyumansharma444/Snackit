import { useLayoutEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { smoothScroll } from '../lib/motion';

const tabs = [
  ['home', 'Home'],
  ['menu', 'Explore'],
  ['saved', 'Saved'],
  ['visits', 'Visits'],
] as const;
type Destination = (typeof tabs)[number][0] | 'profile';

// Keep the artwork's footprint fixed while its highlight moves between tabs.
function TabArtwork({ name }: { name: Destination }) {
  const art = {
    home: (
      <>
        <path
          className="paint"
          d="M3.3 11.2q-.25-2 1.7-3.5l7-5.1q2-1.5 4 0l7 5.1q1.9 1.5 1.7 3.5L23.6 22c-.2 2-1.4 3-3.5 3H7.9c-2.1 0-3.3-1-3.5-3Z"
        />
        <path className="cut" d="M10.6 25v-5.3a3.4 3.4 0 0 1 6.8 0V25Z" />
        <path d="M5.5 7V4.5" />
      </>
    ),
    menu: (
      <>
        <rect className="paint" x="3" y="3" width="9" height="9" rx="3.1" />
        <circle cx="20.6" cy="7.4" r="4.5" />
        <circle cx="7.5" cy="20.5" r="4.5" />
        <rect className="paint" x="16" y="16" width="9" height="9" rx="3.1" />
      </>
    ),
    saved: (
      <>
        <path
          className="paint"
          d="M14 24.4C12.3 23.5 2.5 16.7 2.5 10c0-6.8 7.8-9.2 11.5-3.6C17.7.8 25.5 3.2 25.5 10c0 6.7-9.8 13.5-11.5 14.4Z"
        />
        <path className="glint" d="M6.2 10.2q0-2.6 2.4-3.1" />
      </>
    ),
    visits: (
      <>
        <path className="paint" d="M4 10.2A10.7 10.7 0 1 1 3.9 18" />
        <path d="M2.4 5.8v5.1h5.1M14 7.5V14l4.2 2.6" />
      </>
    ),
    profile: (
      <>
        <circle className="paint" cx="14" cy="8" r="5.2" />
        <path
          className="paint"
          d="M4.4 22.5c0-4.1 4.3-6.8 9.6-6.8s9.6 2.7 9.6 6.8c0 2-2 2.4-9.6 2.4s-9.6-.4-9.6-2.4Z"
        />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 28 28"
      width="25"
      height="25"
      stroke="currentColor"
      strokeWidth="1.8"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {art[name]}
    </svg>
  );
}

type ScrollState = 'top' | 'down' | 'up';
function useScrollDirection(page: string) {
  const [direction, setDirection] = useState<ScrollState>('top');
  useLayoutEffect(() => {
    let anchor = window.scrollY;
    let direction: ScrollState = 'top';
    let frame = 0;
    setDirection('top');
    function update() {
      frame = 0;
      const y = Math.max(
        0,
        Math.min(
          window.scrollY,
          document.documentElement.scrollHeight - innerHeight
        )
      );
      const delta = y - anchor;
      // Ignore small reversals caused by finger jitter and rubber-band scrolling.
      if (y > 48 && delta < 16 && delta > -9) return;
      anchor = y;
      const next =
        y <= 48 ? 'top' : delta > 0 ? 'down' : y >= 360 ? 'up' : 'top';
      if (next !== direction) {
        direction = next;
        setDirection(next);
      }
    }
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, [page]);
  return direction;
}

export function MobileNavigation({
  page,
  navigate,
}: {
  page: string;
  navigate: (path: string) => void;
}) {
  const direction = useScrollDirection(page);
  const active = [
    'category',
    'product',
    'store',
    'store_route',
    'search',
  ].includes(page)
    ? 'menu'
    : page;
  const selected = tabs.findIndex(([name]) => name === active);
  function tab(name: Destination, label: string) {
    return (
      <button
        type="button"
        key={name}
        className={name === 'profile' ? 'account-tab' : undefined}
        aria-current={name === active ? 'page' : undefined}
        onClick={() => navigate('/' + name)}
      >
        <TabArtwork name={name} />
        <span>{label}</span>
      </button>
    );
  }
  return (
    <>
      <button
        className="return-top"
        aria-hidden={direction !== 'up'}
        tabIndex={direction === 'up' ? 0 : -1}
        onClick={() => window.scrollTo({ top: 0, behavior: smoothScroll() })}
      >
        <ArrowUp size={16} />
        Back to top
      </button>
      <nav
        aria-label="Main"
        className="mobile-nav"
        data-hidden={direction === 'down'}
      >
        <div className="nav-tabs">
          <span className="nav-track" aria-hidden="true">
            <i
              style={{
                transform:
                  'translate3d(' + Math.max(selected, 0) * 100 + '%,0,0)',
                opacity: selected < 0 ? 0 : 1,
              }}
            />
          </span>
          {tabs.map(([name, label]) => tab(name, label))}
        </div>
        {tab('profile', 'Account')}
      </nav>
    </>
  );
}
