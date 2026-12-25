import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useLayoutEffect,
} from 'react';
import {
  parseAppRoute,
  filterVendorsForDiscovery,
} from './utils/platformLogic';
import {
  dietMenus,
  type Diet,
  Actions,
  Identity,
  Vendor,
  Stall,
  locations,
  Location,
} from './model';
import { api, post, sessionKey, sessionEnded, logout } from './lib/api';
import { Shell, Empty, Back } from './components/Shell';
import { Discover, Stalls } from './components/Discover';
import { pageDirection, smoothScroll } from './lib/motion';
import Details from './components/ProductAndStorePages';

const Auth = lazy(() => import('./components/AuthAndOnboardingFlow'));
const Account = lazy(() => import('./components/CustomerProfileView'));
const Info = lazy(() => import('./components/WebsiteReviewsAndFooter'));
import Scan from './components/QrCheckInModal';
const Admin = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({
    default: m.AdminDashboard,
  }))
);
const Partner = lazy(() =>
  import('./components/VendorDashboard').then((m) => ({
    default: m.VendorDashboard,
  }))
);
function initialPath() {
  const q = new URLSearchParams(location.search);
  if (q.get('mode') === 'partner_wizard' || q.get('partner') === '1')
    return '/partner-onboarding';
  return location.pathname === '/' ? '/home' : location.pathname;
}
function useRoute() {
  const [{ path, direction, showDish }, set] = useState(() => ({
    path: initialPath(),
    direction: 'forward',
    showDish: false,
  }));
  const current = useRef(path);
  const display = useCallback((url: string, back = false) => {
    const from = current.current;
    current.current = url;
    const target = parseAppRoute(url);
    set({
      path: url,
      direction: pageDirection(parseAppRoute(from).page, target.page, back),
      showDish: !back && target.page === 'product',
    });
  }, []);
  useEffect(() => {
    history.replaceState(
      { ...history.state, snackit: true },
      '',
      path + location.search
    );
    const pop = () => {
      display(location.pathname, true);
    };
    history.scrollRestoration = 'manual';
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);
  const go = useCallback(
    (url: string) => {
      if (location.pathname !== url) {
        history.replaceState({ ...history.state, y: scrollY }, '');
        history.pushState({ snackit: true, back: true }, '', url);
        display(url);
      } else window.scrollTo({ top: 0, behavior: smoothScroll() });
    },
    [display]
  );
  const back = () => (history.state?.back ? history.back() : go('/home'));
  const route = useMemo(() => parseAppRoute(path), [path]);
  useLayoutEffect(() => {
    document.title =
      'Snackit · ' +
      (route.page === 'home'
        ? 'Street food near you'
        : route.page === 'info'
          ? route.infoSlug
          : route.page.replaceAll('_', ' '));
    window.scrollTo({
      top: history.state?.y ?? 0,
      left: 0,
      behavior: 'instant',
    });
  }, [route]);
  return { route, go, back, path, direction, showDish };
}
export default function App() {
  const { route, go, back, path, direction, showDish } = useRoute(),
    page = route.page;
  const [identity, identify] = useState<Identity | null>(null),
    [restoring, restore] = useState(!!localStorage.getItem(sessionKey));
  const [login, showLogin] = useState(false),
    [qr, scan] = useState<Vendor | null>(null),
    [notice, notify] = useState('');
  const [place, choose] = useState<Location>(
    () =>
      locations.find((l) => l.area === localStorage.getItem('snackit.area')) ||
      locations[0]
  );
  const [data, load] = useState<Stall[] | null>(null),
    [sample, demo] = useState(false),
    [pending, wait] = useState(true);
  const [rev, bump] = useState(0),
    [query, setQuery] = useState('');
  const refresh = () => bump((i) => i + 1);
  const role = identity?.user.role;
  const partnerWorkspace = page === 'vendor' && role === 'vendor';
  const signingOut = useRef(false);
  useEffect(() => {
    if (!restoring) return;
    let ignore = false;
    api('auth/session')
      .then((sess) => {
        if (ignore) return;
        identify(sess);
        if (!sess.user.onboardingCompleted && sess.user.role === 'customer')
          showLogin(true);
      })
      .catch(() => {
        if (!ignore && localStorage.getItem(sessionKey))
          notify('Couldn’t reconnect to your account. Please try again later.');
      })
      .finally(() => {
        if (!ignore) restore(false);
      });
    return () => {
      ignore = true;
    };
  }, [restoring]);
  useEffect(() => {
    function expired() {
      identify(null);
      restore(false);
      load(null);
      scan(null);
      showLogin(false);
      void logout().catch(() => {});
      notify('Session ended. Sign in again to continue.');
    }
    window.addEventListener(sessionEnded, expired);
    return () => window.removeEventListener(sessionEnded, expired);
  }, []);
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === sessionKey || e.key === null) location.reload();
    }
    addEventListener('storage', sync);
    return () => removeEventListener('storage', sync);
  }, []);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(''), 4000);
      return () => clearTimeout(t);
    }
  }, [notice]);
  useEffect(() => {
    if (partnerWorkspace) return;
    const ctrl = new AbortController();
    let done = false;
    wait(true);
    async function preview() {
      const { default: example } = await import('./sample.json');
      if (!ctrl.signal.aborted && !done) {
        load(example);
        demo(true);
      }
    }
    const t = setTimeout(() => {
      if (!data) void preview();
    }, 650);
    const timeout = setTimeout(() => {
      if (!ctrl.signal.aborted) {
        ctrl.abort();
        wait(false);
      }
    }, 20000);
    api('vendors', { signal: ctrl.signal }, !!identity)
      .then((r) => {
        if (!Array.isArray(r.vendors)) throw Error();
        if (!ctrl.signal.aborted) {
          done = true;
          load(r.vendors);
          demo(false);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) return preview();
      })
      .finally(() => {
        clearTimeout(timeout);
        clearTimeout(t);
        if (!ctrl.signal.aborted) wait(false);
      });
    const retry = () => refresh();
    window.addEventListener('online', retry);
    return () => {
      ctrl.abort();
      clearTimeout(timeout);
      clearTimeout(t);
      window.removeEventListener('online', retry);
    };
  }, [
    identity?.user.uid,
    identity?.user.onboardingCompleted,
    rev,
    partnerWorkspace,
  ]);
  const [guestDiet, guestChoice] = useState<Diet>(() => {
    const d = localStorage.getItem('snackit.food');
    return d === 'veg' || d === 'non_veg' || d === 'pure_veg' ? d : 'all';
  });
  const diet = (identity?.customerProfile?.dietaryPreference ||
    guestDiet) as Diet;
  const pendingDiet = useRef(Promise.resolve());
  function chooseDiet(value: Diet) {
    if (!identity?.customerId || !identity.customerProfile) {
      guestChoice(value);
      localStorage.setItem('snackit.food', value);
      return;
    }
    const uid = identity.user.uid;
    identify({
      ...identity,
      customerProfile: {
        ...identity.customerProfile,
        dietaryPreference: value,
      },
    });
    pendingDiet.current = pendingDiet.current.then(async () => {
      if (activeId.current !== uid) return;
      try {
        await post('customer/diet', { dietaryPreference: value });
      } catch {
        notify(
          'Food filter applied for now. Could not save it to your profile.'
        );
      }
    });
  }
  const activeId = useRef(identity?.user.uid);
  activeId.current = identity?.user.uid;
  const vendors = useMemo(
    () =>
      filterVendorsForDiscovery(dietMenus(data || [], diet), {
        userLat: place.lat,
        userLng: place.lng,
      }),
    [data, place, diet]
  );
  const signedIn = (sess: Identity) => {
    restore(false);
    localStorage.setItem(sessionKey, String(Date.now()));
    identify(sess);
    showLogin(false);
    if (sess.user.role !== 'customer') {
      scan(null);
      go('/' + sess.user.role);
    } else if (['admin', 'vendor', 'partner_onboarding'].includes(page))
      go('/home');
  };
  const signOut = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    restore(false);
    try {
      await logout();
    } catch {
      notify('Couldn’t finish signing out. Please check your connection.');
    } finally {
      identify(null);
      showLogin(false);
      load(null);
      scan(null);
      go('/home');
      signingOut.current = false;
    }
  };
  const busy = useRef(new Set<string>());
  function customer() {
    if (!identity) {
      showLogin(true);
      return false;
    }
    if (
      identity.user.role === 'customer' &&
      !identity.user.onboardingCompleted
    ) {
      showLogin(true);
      return false;
    }
    if (!identity.customerId) {
      notify('This feature needs a customer account.');
      return false;
    }
    if (sample) {
      notify('Reconnect to use this feature with live menus.');
      return false;
    }
    return true;
  }
  async function save(v: Vendor) {
    if (!customer() || busy.current.has(v.vendorId)) return;
    busy.current.add(v.vendorId);
    try {
      const r = await post(
        'vendors/' + encodeURIComponent(v.vendorId) + '/favourite',
        {}
      );
      load(
        (items) =>
          items?.map((i) =>
            i.vendorId === v.vendorId ? { ...i, isFavourite: r.isFavourite } : i
          ) ?? null
      );
      notify(r.isFavourite ? 'Stall saved' : 'Stall removed from saved');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      busy.current.delete(v.vendorId);
    }
  }
  function record(v: Vendor, eventType: string, menuItemId?: number) {
    if (!sample)
      void api(
        'vendors/' + encodeURIComponent(v.vendorId) + '/engagement',
        {
          method: 'POST',
          body: JSON.stringify({
            eventType,
            menuItemId,
            searchQuery: page === 'search' ? query : undefined,
          }),
        },
        !!identity
      ).catch(() => {});
  }
  const a: Actions = {
    diet,
    chooseDiet,
    identity,
    go,
    back,
    location: place,
    sample,
    login: () => showLogin(true),
    save,
    refresh,
    store(v) {
      record(v, 'profile_view');
      go('/store/' + encodeURIComponent(v.vendorId));
    },
    route(v) {
      record(v, 'direction_request');
      go('/route/' + encodeURIComponent(v.vendorId));
    },
    dish(e) {
      record(e.vendor, 'search_hit', e.item.id);
      go('/product/' + e.item.id);
    },
    checkIn(v) {
      if (identity && !customer()) return;
      if (sample) {
        notify('Reconnect to check in at a live stall.');
        return;
      }
      scan(v);
    },
  };
  const spinner = (
    <div className="loading snack-loader" role="status">
      <div className="loader-ring" aria-hidden="true">
        <img src="/mark.svg" alt="" />
        <i />
        <i />
        <i />
      </div>
      <strong>snackit</strong>
      <span className="muted">Finding your next bite…</span>
    </div>
  );
  function render() {
    if (page === 'info') return <Info slug={route.infoSlug} a={a} />;
    if (page === 'admin' || page === 'vendor') {
      if (restoring) return spinner;
      return (
        <Empty
          title={page === 'admin' ? 'Admin console' : 'Partner dashboard'}
          note={
            page === 'admin'
              ? 'Use the Google account assigned the admin role. Sign out of your stall account first.'
              : 'Sign in with your partner account to continue.'
          }
          action={identity ? 'Log out' : 'Log in'}
          onClick={identity ? signOut : a.login}
        />
      );
    }
    if (['visits', 'profile', 'help'].includes(page))
      return restoring ? (
        spinner
      ) : (
        <Account
          a={a}
          page={page}
          signOut={signOut}
          vendors={vendors}
          update={identify}
        />
      );
    if (!data || (page === 'saved' && restoring)) return spinner;
    if (page === 'saved') {
      const list = vendors.filter((v) => v.isFavourite);
      return (
        <div className="wrap subpage">
          <Back title="Saved stalls" a={a} />
          {list.length ? (
            <Stalls a={a} list={list} />
          ) : (
            <Empty
              title={
                identity && sample
                  ? 'Saved places are offline'
                  : identity
                    ? 'No saved stalls yet'
                    : 'Keep your favourites close'
              }
              note={
                identity && sample
                  ? 'Reconnect to see your saved stalls.'
                  : identity
                    ? 'Tap the heart on a dish or stall to save the place here.'
                    : 'Log in to save your go-to places across devices.'
              }
              action={identity ? 'Explore food' : 'Log in'}
              onClick={identity ? () => go('/menu') : a.login}
            />
          )}
        </div>
      );
    }
    if (
      route.page === 'store' ||
      route.page === 'product' ||
      route.page === 'store_route'
    )
      return (
        <Details a={a} route={route} vendors={vendors} showDish={showDish} />
      );
    return (
      <Discover
        a={a}
        page={page === 'partner_onboarding' ? 'home' : page}
        vendors={vendors}
        category={route.page === 'category' ? route.categoryId : undefined}
        query={query}
        setQuery={setQuery}
      />
    );
  }
  if (page === 'admin' && identity && role === 'admin' && !restoring)
    return (
      <Suspense fallback={spinner}>
        <Admin
          key={identity.user.uid}
          path={path}
          go={go}
          signOut={signOut}
          onRefreshGlobalVendors={refresh}
        />
      </Suspense>
    );
  if (page === 'vendor' && identity && role === 'vendor' && !restoring) {
    return (
      <Suspense fallback={spinner}>
        <Partner
          key={identity.user.uid}
          path={path}
          go={go}
          signOut={signOut}
          onRefreshGlobalVendors={refresh}
        />
      </Suspense>
    );
  }
  const partner = page === 'partner_onboarding';
  return (
    <Shell
      a={a}
      page={page}
      signOut={signOut}
      choose={(l) => {
        choose(l);
        localStorage.setItem('snackit.area', l.area);
      }}
      pending={pending}
      retry={refresh}
    >
      <Suspense fallback={spinner}>
        <div
          key={path}
          className="page"
          data-page={page}
          data-direction={direction}
        >
          {render()}
        </div>
      </Suspense>
      <Suspense fallback={null}>
        {(login || (partner && !restoring)) && (
          <Auth
            identity={identity}
            partner={partner}
            place={place}
            complete={signedIn}
            close={() => {
              showLogin(false);
              if (partner) go('/home');
            }}
          />
        )}
        {qr && (
          <Scan
            v={qr}
            loggedIn={
              !!identity?.customerId && !!identity.user.onboardingCompleted
            }
            login={() => showLogin(true)}
            close={() => scan(null)}
            complete={() => {
              scan(null);
              refresh();
              a.store(qr);
              notify('Checked in. You can now review this stall.');
            }}
          />
        )}
      </Suspense>
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </Shell>
  );
}
