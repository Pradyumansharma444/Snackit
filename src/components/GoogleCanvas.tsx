import { useEffect, useRef, useState } from 'react';
import { loadMap } from '../utils/googleDirections';
import { validPoint, separation, type Point } from '../utils/directions';
import { isReduced } from '../lib/motion';
import { point, type CanvasProps } from './mapCanvas';

function pin(kind: string) {
  const node = document.createElement('div');
  node.className = 'sn-pin ' + kind;
  const circle = document.createElement('span');
  if (kind === 'nearby' || kind === 'target') {
    const image = document.createElement('img');
    image.src = '/mark.svg';
    image.alt = '';
    circle.append(image);
  }
  node.append(circle);
  if (kind === 'target') {
    const label = document.createElement('b');
    label.className = 'sn-label';
    label.textContent = 'Destination';
    node.append(label);
  }
  return node;
}

export default function GoogleCanvas({
  v,
  vendors,
  here,
  fix,
  result,
  select,
  controls,
  following,
  trackUser,
  tileError,
  updating,
}: CanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map>();
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === 'dark'
  );
  const dest = point(v);
  const live = useRef(here);
  live.current = here;

  useEffect(() => {
    const observer = new MutationObserver(() =>
      setDark(document.documentElement.dataset.theme === 'dark')
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    const canvas = host.current!;
    const win = window as Window & { gm_authFailure?: () => void };
    const previous = win.gm_authFailure;
    const fail = () => {
      if (active) tileError(true);
    };
    win.gm_authFailure = fail;
    const timeout = setTimeout(fail, 16000);
    tileError(false);
    let instance: google.maps.Map | undefined;
    loadMap()
      .then(([maps]) => {
        if (!active) return;
        instance = new maps.Map(canvas, {
          center: dest,
          zoom: 16,
          maxZoom: 19,
          minZoom: 3,
          mapId: import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID',
          colorScheme: dark ? 'DARK' : 'LIGHT',
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: 'cooperative',
          zoomControl: true,
          zoomControlOptions: {
            position: google.maps.ControlPosition.RIGHT_TOP,
          },
        });
        google.maps.event.addListenerOnce(instance, 'tilesloaded', () => {
          clearTimeout(timeout);
          if (active) tileError(false);
        });
        instance.addListener('dragstart', () => {
          following.current = false;
          trackUser.current = false;
        });
        instance.addListener('click', () => select(null));
        setMap(instance);
      })
      .catch(fail);
    return () => {
      active = false;
      clearTimeout(timeout);
      win.gm_authFailure = previous;
      if (instance) google.maps.event.clearInstanceListeners(instance);
      canvas.replaceChildren();
    };
  }, [dark]);
  useEffect(() => {
    if (!map) return;
    const markers = vendors
      .filter((s) => validPoint(point(s)))
      .map((s) => {
        const target = s.vendorId === v.vendorId;
        const marker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position: point(s),
          title: s.businessName,
          zIndex: target ? 800 : 1,
          gmpClickable: true,
        });
        marker.append(pin(target ? 'target' : 'nearby'));
        marker.addEventListener('gmp-click', () =>
          select(target ? null : s.vendorId)
        );
        return marker;
      });
    return () =>
      markers.forEach((m) => {
        m.map = null;
      });
  }, [map, vendors, v.vendorId]);
  const current = useRef<google.maps.marker.AdvancedMarkerElement>(null);
  const accuracy = useRef<google.maps.Circle>(null);
  useEffect(() => {
    if (!map) return;
    const marker = new google.maps.marker.AdvancedMarkerElement({
      map,
      position: here,
      zIndex: 1000,
      anchorTop: '-50%',
      title: fix ? 'Current GPS position' : 'Selected area',
    });
    marker.append(pin(fix ? 'gps' : 'area'));
    current.current = marker;
    const ring = new google.maps.Circle({
      map,
      center: here,
      radius: fix?.accuracy || 0,
      fillColor: '#3277ff',
      fillOpacity: 0.1,
      strokeWeight: 1,
      strokeColor: '#3877ff',
      strokeOpacity: 0.32,
      clickable: false,
    });
    accuracy.current = ring;
    return () => {
      marker.map = null;
      ring.setMap(null);
      current.current = null;
      accuracy.current = null;
    };
  }, [map, !!fix]);
  useEffect(() => {
    if (current.current) current.current.position = here;
    accuracy.current?.setCenter(here);
    accuracy.current?.setRadius(fix?.accuracy || 0);
    if (trackUser.current && fix) map?.panTo(here);
  }, [map, here.lat, here.lng, fix?.accuracy]);
  useEffect(() => {
    if (!map) return;
    const frame = (points: Point[]) => {
      if (!points.length) return;
      const bounds = new google.maps.LatLngBounds();
      points.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { top: 94, left: 38, bottom: 83, right: 65 });
    };
    const fit = () => frame([dest, live.current, ...(result?.line || [])]);
    controls.current = {
      fit,
      all: () => frame(vendors.map(point).filter(validPoint)),
      locate: () => {
        map.setZoom(17);
        map.panTo(live.current);
      },
    };
    if (following.current && !updating) fit();
    const observer = new ResizeObserver(() => {
      if (following.current) fit();
    });
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      controls.current = null;
    };
  }, [map, result, !!fix, v.vendorId, vendors, updating]);
  useEffect(() => {
    if (!map || !result) return;
    const lines: google.maps.Polyline[] = [];
    const draw = (
      path: Point[],
      strokeColor: string,
      strokeWeight: number,
      options: google.maps.PolylineOptions = {}
    ) => {
      const line = new google.maps.Polyline({
        map,
        path,
        clickable: false,
        strokeColor,
        strokeWeight,
        zIndex: lines.length + 1,
        ...options,
      });
      lines.push(line);
      return line;
    };
    const path = result.line;
    for (const [a, b] of [
      [here, path[0]],
      [path[path.length - 1], dest],
    ]) {
      const gap = separation(a, b);
      if (gap > 4 && gap < 180)
        draw([a, b], '#367bff', 0, {
          icons: [
            {
              icon: {
                path: google.maps.SymbolPath.CIRCLE,
                scale: 2,
                fillOpacity: 1,
                fillColor: '#367bff',
              },
              repeat: '8px',
            },
          ],
        });
    }
    draw(path, dark ? '#101e38' : '#fff', 11);
    draw(path, dark ? '#4e97ff' : '#2266ef', 7);
    result.traffic?.forEach((s) =>
      draw(s.line, s.jam ? '#ea374b' : '#ff9d18', 7)
    );
    const arrow = {
      path: google.maps.SymbolPath.FORWARD_OPEN_ARROW,
      scale: 1.6,
      strokeColor: '#fff',
      strokeWeight: 2,
      strokeOpacity: 0.95,
    };
    const trail = draw(path, '#fff', 0, {
      icons: [{ icon: arrow, offset: '0px', repeat: '62px' }],
    });
    const timer = isReduced()
      ? undefined
      : window.setInterval(() => {
          if (!document.hidden)
            trail.set('icons', [
              {
                icon: arrow,
                offset: (Math.floor(performance.now() / 48) % 62) + 'px',
                repeat: '62px',
              },
            ]);
        }, 64);
    return () => {
      clearInterval(timer);
      lines.forEach((l) => l.setMap(null));
    };
  }, [map, result, dark]);
  return <div ref={host} className="sn-canvas sn-google" />;
}
