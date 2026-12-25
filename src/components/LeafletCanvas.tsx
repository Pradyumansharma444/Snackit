import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { point, type CanvasProps } from './mapCanvas';
import { shortName } from '../model';
import { validPoint, separation } from '../utils/directions';
import { isReduced } from '../lib/motion';
const pin = (kind: string) =>
  L.divIcon({
    className: 'sn-pin ' + kind,
    iconSize: [38, 38],
    iconAnchor: [19, kind === 'gps' || kind === 'area' ? 19 : 40],
    html:
      kind === 'gps' || kind === 'area'
        ? '<span></span>'
        : '<span><img src="/mark.svg" alt=""></span>',
  });
function label(text: string) {
  const node = document.createElement('span');
  node.textContent = text;
  return node;
}

export default function LeafletCanvas({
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
  const dest = point(v);
  const fit = useRef<() => void>(() => {});
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null),
    current = useRef<L.Marker | null>(null),
    accuracyRing = useRef<L.Circle | null>(null);
  useEffect(() => {
    const m = L.map(host.current!, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
      zoomAnimation: !isReduced(),
      fadeAnimation: !isReduced(),
      maxZoom: 19,
      minZoom: 3,
    }).setView(dest, 16);
    map.current = m;
    tileError(false);
    m.attributionControl.setPrefix(false);
    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Fix the map</a>',
        maxZoom: 19,
        keepBuffer: 1,
      }
    );
    let loaded = false;
    tiles
      .on('tileload', () => {
        loaded = true;
        tileError(false);
      })
      .on('tileerror', () => {
        if (!loaded) tileError(true);
      })
      .addTo(m);
    L.control.zoom({ position: 'topright' }).addTo(m);
    m.on('dragstart', () => {
      following.current = false;
      trackUser.current = false;
    }).on('click', () => select(null));
    const observer = new ResizeObserver(() => {
      m.invalidateSize({ pan: false });
      if (following.current) fit.current();
    });
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      tiles.off();
      m.remove();
      map.current = null;
      current.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current!,
      group = L.layerGroup().addTo(m);
    for (const s of vendors) {
      if (!validPoint(point(s))) continue;
      const target = s.vendorId === v.vendorId;
      const marker = L.marker(point(s), {
        icon: pin(target ? 'target' : 'nearby'),
        title: s.businessName,
        alt: s.businessName,
        zIndexOffset: target ? 800 : 0,
      }).addTo(group);
      marker.on('click', () => select(target ? null : s.vendorId));
      if (target)
        marker.bindTooltip(label('Destination'), {
          permanent: true,
          direction: 'top',
          offset: [0, -39],
          className: 'sn-label',
        });
      else
        marker.bindTooltip(label(shortName(s)), {
          direction: 'top',
          offset: [0, -38],
        });
    }
    return () => {
      group.remove();
    };
  }, [vendors, v.vendorId]);
  useEffect(() => {
    const m = map.current!;
    const user = L.marker(here, {
      icon: pin(fix ? 'gps' : 'area'),
      zIndexOffset: 1000,
      title: fix ? 'Current GPS position' : 'Selected area',
    }).addTo(m);
    current.current = user;
    const ring = L.circle(here, {
      radius: fix?.accuracy || 0,
      color: '#2873ed',
      fillOpacity: 0.08,
      opacity: 0.2,
      weight: 1,
      interactive: false,
    }).addTo(m);
    accuracyRing.current = ring;
    return () => {
      user.remove();
      ring.remove();
      current.current = null;
      accuracyRing.current = null;
    };
  }, [!!fix]);
  useEffect(() => {
    current.current?.setLatLng(here);
    accuracyRing.current?.setLatLng(here).setRadius(fix?.accuracy || 0);
    if (trackUser.current && fix) {
      map.current?.panTo(fix, { animate: !isReduced(), duration: 0.45 });
    }
  }, [here.lat, here.lng, fix?.accuracy]);
  useEffect(() => {
    const m = map.current!;
    const group = L.layerGroup().addTo(m);
    if (result) {
      const opts = {
        interactive: false,
        lineCap: 'round' as const,
        lineJoin: 'round' as const,
      };
      const lastPoint = result.line[result.line.length - 1];
      for (const [a, b] of [
        [here, result.line[0]],
        [lastPoint, dest],
      ]) {
        if (separation(a, b) > 4 && separation(a, b) < 180)
          L.polyline([a, b], {
            ...opts,
            color: '#386adf',
            weight: 4,
            dashArray: '1 7',
          }).addTo(group);
      }
      L.polyline(result.line, {
        ...opts,
        color: 'white',
        weight: 11,
        opacity: 0.94,
      }).addTo(group);
      L.polyline(result.line, { ...opts, color: '#2357de', weight: 7 }).addTo(
        group
      );
      L.polyline(result.line, {
        ...opts,
        color: '#88ceff',
        weight: 3,
        dashArray: '6 24',
        className: 'sn-trail',
      }).addTo(group);
    }
    const frame = (animate: boolean) => {
      const bounds = L.latLngBounds([dest, here, ...(result?.line || [])]);
      m.fitBounds(bounds, {
        maxZoom: 17,
        paddingTopLeft: [36, 94],
        paddingBottomRight: [64, 48],
        animate: animate && !isReduced(),
        duration: 0.48,
      });
    };
    fit.current = () => frame(false);
    if (following.current && !updating) frame(!!result);
    return () => {
      group.remove();
    };
  }, [result, v.vendorId, here.lat, here.lng, updating]);

  useEffect(() => {
    controls.current = {
      fit: () => fit.current(),
      locate: () => map.current?.setView(here, 17, { animate: !isReduced() }),
      all: () => {
        const pins = vendors.map(point).filter(validPoint);
        if (pins.length)
          map.current?.fitBounds(L.latLngBounds(pins), {
            maxZoom: 16,
            paddingTopLeft: [38, 96],
            paddingBottomRight: [66, 74],
            animate: !isReduced(),
          });
      },
    };
    return () => {
      controls.current = null;
    };
  }, [vendors, here]);
  return <div ref={host} className="sn-canvas" />;
}
