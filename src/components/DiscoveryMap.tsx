import { useEffect, useRef, useState } from 'react';
import { lazy, Suspense } from 'react';
import { point, type MapControls } from './mapCanvas';
import { googleRoad, useGoogleMaps } from '../utils/googleDirections';
const Canvas = useGoogleMaps
  ? lazy(() => import('./GoogleCanvas'))
  : lazy(() => import('./LeafletCanvas'));
import './directions.css';
import {
  Car,
  Footprints,
  LocateFixed,
  Maximize,
  Navigation,
  ScanLine,
  ChevronRight,
  MapPin,
  RefreshCw,
  Store,
  ArrowUpRight,
} from 'lucide-react';
import { Actions, Vendor, shortName } from '../model';
import { Back } from './Shell';

import {
  Point,
  Travel,
  Road,
  validPoint,
  formatMeters,
  road,
  separation,
} from '../utils/directions';

type Fix = Point & { accuracy: number };
function usePosition() {
  const [fix, set] = useState<Fix | null>(null),
    [issue, report] = useState(''),
    [attempt, retry] = useState(0);
  useEffect(() => {
    set(null);
    report('');
    if (!navigator.geolocation) {
      report('Location unavailable.');
      return;
    }
    let alive = true;
    let watch: number | undefined;
    const stop = () => {
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      watch = undefined;
    };
    function start() {
      if (document.hidden || !alive) {
        stop();
        return;
      }
      if (watch !== undefined) return;
      watch = navigator.geolocation.watchPosition(
        ({ coords: c }) => {
          if (!alive || document.hidden) return;
          const p = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy };
          if (!validPoint(p) || p.accuracy > 250) {
            report('GPS accuracy is low.');
            set(null);
            return;
          }
          report('');
          set(p);
        },
        (e) => {
          if (alive) {
            set(null);
            report(
              e.code === 1
                ? 'Location access is off.'
                : 'GPS signal unavailable.'
            );
          }
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
      );
    }
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      alive = false;
      stop();
      document.removeEventListener('visibilitychange', start);
    };
  }, [attempt]);
  return { fix, issue, retry: () => retry((n) => n + 1) };
}

export default function Directions({
  a,
  v,
  vendors,
}: {
  a: Actions;
  v: Vendor;
  vendors: Vendor[];
}) {
  const { fix, issue, retry } = usePosition();
  const [mode, change] = useState<Travel>('foot'),
    [all, showAll] = useState(false);
  const [retryId, refresh] = useState(0),
    [tileFailure, tileError] = useState(false);
  const [routing, setRoute] = useState<{
    key: string;
    result?: Road;
    error?: boolean;
    start?: Point;
    mode?: Travel;
    vendorId?: string;
  }>({ key: '' });
  const dest = point(v);
  const [origin, move] = useState<Point | null>(null);
  const last = useRef(0);
  useEffect(() => {
    if (!fix) {
      move(null);
      return;
    }
    if (origin && separation(fix, origin) < Math.max(24, fix.accuracy * 0.6))
      return;
    const update = () => {
      last.current = Date.now();
      move(fix);
    };
    const delay = origin
      ? Math.max(
          0,
          last.current +
            (useGoogleMaps && mode === 'foot' ? 30000 : 10000) -
            Date.now()
        )
      : 0;
    if (!delay) {
      update();
      return;
    }
    const t = setTimeout(update, delay);
    return () => clearTimeout(t);
  }, [fix, origin, mode]);
  const start = origin ?? a.location;
  const here = fix ?? a.location;
  const key = [
    v.vendorId,
    dest.lat,
    dest.lng,
    start.lat,
    start.lng,
    mode,
    retryId,
  ].join('/');
  const updating =
    routing.key !== key &&
    routing.vendorId === v.vendorId &&
    routing.mode === mode &&
    !!routing.start &&
    !!origin &&
    separation(start, routing.start) < 100;
  const result = routing.key === key || updating ? routing.result : undefined;
  const failed = routing.key === key && routing.error;
  const arrived = !!fix && fix.accuracy <= 60 && separation(fix, dest) <= 35;
  const same = separation(start, dest) < 8;
  useEffect(() => {
    if (same || arrived || (fix ? !origin : origin || !issue)) return;
    const ctrl = new AbortController();
    let disposed = false;
    const timer = setTimeout(() => {
      ctrl.abort();
      if (!disposed) setRoute({ key, error: true });
    }, 16000);
    const t = setTimeout(() => {
      (useGoogleMaps ? googleRoad : road)(start, dest, mode, ctrl.signal)
        .then((result) => {
          if (!disposed && !ctrl.signal.aborted)
            setRoute({ key, result, start, mode, vendorId: v.vendorId });
        })
        .catch(() => {
          if (!disposed) setRoute({ key, error: true });
        })
        .finally(() => clearTimeout(timer));
    }, 350);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(t);
      ctrl.abort();
    };
  }, [key, same, arrived, !!origin, !!fix, issue]);
  const controls = useRef<MapControls | null>(null),
    trackUser = useRef(false),
    following = useRef(true);
  const [baseRetry, reload] = useState(0);
  const [selected, select] = useState<string | null>(null);
  const other = vendors.find((s) => s.vendorId === selected);
  return (
    <div className="wrap subpage sn-directions">
      <Back title="Directions" a={a} />
      <div className="sn-layout">
        <section className="sn-map" aria-label="Stalls and route map">
          <Suspense fallback={null}>
            <Canvas
              key={baseRetry}
              v={v}
              vendors={vendors}
              here={here}
              fix={fix}
              result={same || arrived ? undefined : result}
              select={select}
              controls={controls}
              following={following}
              trackUser={trackUser}
              tileError={tileError}
              updating={updating}
            />
          </Suspense>
          <div className={'sn-signal ' + (fix ? 'live' : '')}>
            <i />
            {updating
              ? 'Updating route…'
              : fix
                ? 'Live GPS'
                : issue
                  ? 'Area preview'
                  : 'Locating you…'}
          </div>
          {!other && (
            <button
              className="sn-show-stalls"
              onClick={() => {
                following.current = false;
                trackUser.current = false;
                controls.current?.all();
              }}
            >
              <Store size={16} />
              All stalls
            </button>
          )}
          <div className="sn-tools">
            <button
              aria-label="Fit full route"
              onClick={() => {
                following.current = true;
                trackUser.current = false;
                select(null);
                controls.current?.fit();
              }}
            >
              <Maximize size={19} />
            </button>
            <button
              aria-label="Find my location"
              onClick={() => {
                trackUser.current = true;
                select(null);
                if (!fix) {
                  following.current = false;
                  retry();
                } else {
                  following.current = false;
                  controls.current?.locate();
                }
              }}
            >
              <LocateFixed size={23} />
            </button>
          </div>
          {tileFailure && (
            <button
              className="sn-map-retry"
              onClick={() => reload((x) => x + 1)}
            >
              Map unavailable · Retry
            </button>
          )}
          {other && (
            <button className="sn-other" onClick={() => a.route(other)}>
              <Store size={21} />
              <span>
                {shortName(other)}
                <small>Get directions</small>
              </span>
              <ChevronRight size={18} />
            </button>
          )}
        </section>
        <section className="sn-panel">
          <div className="sn-modes">
            {(['foot', 'car'] as const).map((t) => (
              <button
                key={t}
                aria-pressed={mode === t}
                onClick={() => {
                  following.current = true;
                  trackUser.current = false;
                  change(t);
                  showAll(false);
                }}
              >
                {t === 'foot' ? (
                  <>
                    <Footprints size={18} />
                    Walk
                  </>
                ) : (
                  <>
                    <Car size={18} />
                    Drive
                  </>
                )}
              </button>
            ))}
          </div>
          <div className="sn-summary">
            <div className="sn-length" aria-live="polite">
              {arrived ? (
                'Near the stall'
              ) : same ? (
                'At the destination pin'
              ) : result ? (
                <>
                  <strong>{result.minutes} min</strong>
                  <span> · {formatMeters(result.meters)}</span>
                </>
              ) : failed ? (
                <button onClick={() => refresh((x) => x + 1)}>
                  <RefreshCw size={16} /> Route unavailable · Retry
                </button>
              ) : (
                'Finding a route…'
              )}
            </div>
            <button className="solid" onClick={() => a.checkIn(v)}>
              <ScanLine size={19} />
              Check in
            </button>
          </div>
          <div className="sn-ends">
            <div>
              <i />
              {fix
                ? 'My location · ±' + Math.round(fix.accuracy) + ' m'
                : a.location.area + ' · Preview'}
            </div>
            <div>
              <MapPin size={20} />
              <button onClick={() => a.store(v)}>
                {v.businessName} <ArrowUpRight size={16} />
              </button>
            </div>
            <p>{v.address}</p>
          </div>
          {issue && (
            <div className="sn-gps-error">
              {issue} Using the selected area.{' '}
              <button onClick={retry}>Retry GPS</button>
            </div>
          )}
          {result && !arrived && !same && result.steps.length > 0 && (
            <div className="sn-steps">
              <button aria-expanded={all} onClick={() => showAll(!all)}>
                <Navigation size={21} />
                <span>
                  {result.steps[0].text}
                  <small>
                    {formatMeters(result.steps[0].meters)} ·{' '}
                    {all ? 'Hide steps' : 'All steps'}
                  </small>
                </span>
                <ChevronRight size={19} />
              </button>
              {all && (
                <ol>
                  {result.steps.slice(1).map((s, i) => (
                    <li key={i}>
                      {s.text} {s.meters > 0 && <b>{formatMeters(s.meters)}</b>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {useGoogleMaps ? (
            <small className="sn-disclosure">
              {result?.warnings?.join(' ')}{' '}
              {mode === 'foot'
                ? 'Walking routes may miss sidewalks or pedestrian paths.'
                : 'Drive times consider traffic where available.'}{' '}
              GPS updates on this page. Route endpoints go to{' '}
              <a
                href="https://policies.google.com/privacy"
                target="_blank"
                rel="noreferrer"
              >
                Google Maps
              </a>
              .
            </small>
          ) : (
            <small className="sn-disclosure">
              GPS updates while this page is visible. Route endpoints are sent
              to{' '}
              <a
                href="https://routing.openstreetmap.de/about.html"
                target="_blank"
                rel="noreferrer"
              >
                FOSSGIS
              </a>{' '}
              for directions.
            </small>
          )}
        </section>
      </div>
    </div>
  );
}
