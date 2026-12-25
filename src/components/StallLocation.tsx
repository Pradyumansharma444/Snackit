import { useEffect, useRef, useState } from 'react';
import { Check, LocateFixed, MapPin } from 'lucide-react';
import './partner.css';
import { gps } from '../lib/api';
import type { Location } from '../model';
import { validPoint, type Point } from '../utils/directions';
import { loadMap, useGoogleMaps } from '../utils/googleDirections';

type Picker = { center: () => Point | undefined; move: (p: Point) => void };
export function StallLocation({
  place,
  pin,
  update,
  missing,
  target,
  lookup,
  automatic,
}: {
  place: Location;
  pin: Point | null;
  update: (point: Point | null) => void;
  missing: boolean;
  target?: Point;
  lookup?: (p: Point, gps: boolean) => void;
  automatic?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const picker = useRef<Picker | null>(null);
  const [attempt, retry] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading'
  );
  const [locating, setLocating] = useState(false);
  const [issue, report] = useState('');
  const [accuracy, accuracyAt] = useState<number>();
  useEffect(() => {
    if (issue || missing || accuracy !== undefined)
      area.current?.scrollIntoView({ block: 'nearest' });
  }, [issue, missing, accuracy]);
  const request = useRef(0);
  const suggestion = useRef<Point | null>(pin || target || null);
  const current = useRef({ lookup, automatic, update });
  current.current = { lookup, automatic, update };
  const started = useRef(false);
  useEffect(() => {
    if (!target || pin) return;
    request.current++;
    setLocating(false);
    suggestion.current = target;
    picker.current?.move(target);
    accuracyAt(undefined);
    report('');
  }, [target]);
  useEffect(() => {
    if (
      !automatic ||
      started.current ||
      status === 'loading' ||
      !navigator.permissions
    )
      return;
    let live = true;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((permission) => {
        if (
          live &&
          permission.state === 'granted' &&
          current.current.automatic
        ) {
          started.current = true;
          void locate(true);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [status, automatic]);
  useEffect(() => {
    const node = host.current!;
    let active = true;
    let dispose = () => {};
    setStatus('loading');
    const failed = () => {
      if (active) setStatus('failed');
    };
    const timer = window.setTimeout(failed, 15000);
    const ready = () => {
      if (active) {
        clearTimeout(timer);
        setStatus('ready');
      }
    };
    const initial = () =>
      suggestion.current || { lat: place.lat, lng: place.lng };
    const changed = () => {
      if (active) {
        current.current.update(null);
        accuracyAt(undefined);
        report('');
      }
    };
    async function init() {
      if (useGoogleMaps) {
        const [maps] = await loadMap();
        if (!active) return;
        const map = new maps.Map(node, {
          center: initial(),
          zoom: suggestion.current ? 18 : 15,
          streetViewControl: false,
          fullscreenControl: false,
          mapTypeControl: false,
          clickableIcons: false,
          gestureHandling: 'cooperative',
          zoomControl: true,
          cameraControl: false,
          colorScheme:
            document.documentElement.dataset.theme === 'dark'
              ? 'DARK'
              : 'LIGHT',
        });
        const handlers = [
          google.maps.event.addListenerOnce(map, 'tilesloaded', ready),
          map.addListener('dragstart', changed),
          map.addListener('zoom_changed', changed),
          map.addListener('click', (event: google.maps.MapMouseEvent) => {
            if (event.latLng) {
              changed();
              map.setCenter(event.latLng);
            }
          }),
          map.addListener('center_changed', () => {
            const center = map.getCenter()?.toJSON();
            if (center) suggestion.current = center;
          }),
        ];
        picker.current = {
          center: () => map.getCenter()?.toJSON(),
          move: (p) => {
            map.setZoom(18);
            map.setCenter(p);
          },
        };
        dispose = () => handlers.forEach((h) => h.remove());
      } else {
        const L = await import('leaflet');
        await import('leaflet/dist/leaflet.css');
        if (!active) return;
        const map = L.map(node, { scrollWheelZoom: false }).setView(
          initial(),
          suggestion.current ? 18 : 15
        );
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
        })
          .once('tileload', ready)
          .addTo(map);
        map.on('dragstart zoomstart', changed).on('click', (e) => {
          changed();
          map.setView(e.latlng, map.getZoom(), { animate: false });
        });
        picker.current = {
          center: () => {
            const { lat, lng } = map.getCenter().wrap();
            return { lat, lng };
          },
          move: (p) => map.setView(p, 18, { animate: false }),
        };
        dispose = () => map.remove();
      }
    }
    function onKeyboard(e: KeyboardEvent) {
      if (
        e.key.startsWith('Arrow') ||
        e.key.startsWith('Page') ||
        e.key === 'Home' ||
        e.key === 'End'
      )
        changed();
    }
    node.addEventListener('keydown', onKeyboard);
    void init().catch(failed);
    return () => {
      active = false;
      node.removeEventListener('keydown', onKeyboard);
      request.current++;
      clearTimeout(timer);
      dispose();
      picker.current = null;
      node.replaceChildren();
    };
  }, [attempt]);
  async function locate(auto = false) {
    const id = ++request.current;
    setLocating(true);
    update(null);
    report('');
    accuracyAt(undefined);
    try {
      const c = await gps();
      if (id !== request.current || (auto && !current.current.automatic))
        return;
      const next = { lat: c.latitude, lng: c.longitude };
      if (!validPoint(next)) throw Error('GPS returned an invalid position.');
      update(null);
      suggestion.current = next;
      picker.current?.move(next);
      current.current.lookup?.(next, true);
      accuracyAt(Math.round(c.accuracy));
      if (status === 'failed' && c.accuracy <= 50) update(next);
    } catch (e) {
      if (id === request.current) report((e as Error).message);
    } finally {
      if (id === request.current) setLocating(false);
    }
  }
  return (
    <div className="partner-location" ref={area} tabIndex={-1}>
      <div className="partner-locate">
        <b>Stall location</b>
        <button
          type="button"
          disabled={locating || status === 'loading'}
          onClick={() => void locate()}
        >
          <LocateFixed size={17} />
          {locating ? 'Locating…' : 'Use current location'}
        </button>
      </div>
      <div className="partner-map">
        <div ref={host} />
        {status === 'ready' ? (
          <MapPin
            className="partner-marker"
            size={43}
            fill={pin ? '#12874c' : '#f64a1a'}
            color="white"
            aria-hidden="true"
          />
        ) : (
          <div className="partner-map-state">
            {status === 'loading' ? (
              'Loading map…'
            ) : (
              <button
                type="button"
                disabled={locating}
                onClick={() => retry((n) => n + 1)}
              >
                Map unavailable · Retry
              </button>
            )}
          </div>
        )}
      </div>
      {issue && (
        <p role="alert">
          {issue}
          {status === 'ready'
            ? ' Tap your stall on the map, then confirm the pin.'
            : ''}
        </p>
      )}
      <div className="partner-pin-row">
        <small role="status">
          {pin ? (
            <>
              <Check size={18} /> Pin confirmed
            </>
          ) : status === 'failed' ? (
            'Retry the map or use precise GPS at your stall.'
          ) : (
            <>
              {' '}
              {accuracy !== undefined && 'GPS ±' + accuracy + ' m. '}Tap your
              stall or move the map to position the pin.
            </>
          )}
        </small>
        {status === 'ready' && !pin && (
          <button
            type="button"
            className="outline"
            disabled={locating}
            onClick={() => {
              const p = picker.current?.center();
              if (!p || !validPoint(p)) {
                report('Choose a valid point on the map.');
                return;
              }
              report('');
              update(p);
              lookup?.(p, false);
            }}
          >
            Confirm pin
          </button>
        )}
      </div>
      {missing && !pin && (
        <p role="alert">Confirm your stall pin before continuing.</p>
      )}
    </div>
  );
}
