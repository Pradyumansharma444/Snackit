import { calculateDistanceMeters } from './platformLogic';
export type Point = { lat: number; lng: number };
export type Travel = 'foot' | 'car';
export type Road = {
  line: Point[];
  traffic?: {line:Point[];jam:boolean}[];
  warnings?: string[];
  meters: number;
  minutes: number;
  steps: { text: string; meters: number }[];
};
export const separation = (a: Point, b: Point) =>
  calculateDistanceMeters(a.lat, a.lng, b.lat, b.lng);
export function validPoint(p: Point) {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180
  );
}
export function formatMeters(n: number) {
  return n >= 1000 ? (n / 1000).toFixed(1) + ' km' : Math.round(n) + ' m';
}
type Step = {
  name: string;
  distance: number;
  maneuver: {
    modifier?: string;
    type: string;
    exit?: number;
    bearing_after?: number;
  };
};
function instruction(s: Step) {
  const m = s.maneuver,
    turn = m.modifier?.replace('uturn', 'a U-turn') || 'straight';
  const direction = [
    'north',
    'northeast',
    'east',
    'southeast',
    'south',
    'southwest',
    'west',
    'northwest',
  ][Math.round((m.bearing_after || 0) / 45) % 8];
  if (m.type === 'arrive') return 'Arrive at the stall';
  const verb =
    m.type === 'depart'
      ? 'Head ' + direction
      : m.type.includes('roundabout') || m.type === 'rotary'
        ? 'Take the roundabout' + (m.exit ? ' exit ' + m.exit : '')
        : m.type === 'fork'
          ? 'Keep ' + turn
          : turn === 'straight'
            ? 'Continue straight'
            : turn === 'a U-turn'
              ? 'Make a U-turn'
              : 'Turn ' + turn;
  return (
    verb + (s.name ? (m.type === 'depart' ? ' on ' : ' onto ') + s.name : '')
  );
}
export function parseRoad(data: any, mode: Travel): Road {
  const r = data?.routes?.[0];
  if (
    !r ||
    !Array.isArray(r.geometry?.coordinates) ||
    r.geometry.coordinates.length < 2 ||
    !Number.isFinite(r.distance) ||
    r.distance < 0 ||
    !Number.isFinite(r.duration) ||
    r.duration < 0
  )
    throw Error('Route unavailable');
  const line: Point[] = r.geometry.coordinates.map(([lng, lat]: number[]) => ({
    lat,
    lng,
  }));
  if (!line.every(validPoint)) throw Error('Invalid route');
  const steps = (r.legs?.[0]?.steps || []).map((s: Step) => ({
    text: instruction(s),
    meters: s.distance,
  }));
  return {
    line,
    meters: r.distance,
    minutes: Math.max(
      1,
      Math.round(mode === 'foot' ? r.distance / 80 : r.duration / 60)
    ),
    steps,
  };
}
let nextSlot = 0;
// Share the public service's request interval across route changes in this tab.
export async function road(
  from: Point,
  to: Point,
  mode: Travel,
  signal: AbortSignal
) {
  const coords = (p: Point) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5);
  while (Date.now() < nextSlot && !signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, nextSlot - Date.now()));
  }
  signal.throwIfAborted();
  nextSlot = Date.now() + 1100;
  const base =
    import.meta.env.VITE_ROUTING_BASE_URL || 'https://routing.openstreetmap.de';
  const url =
    base +
    '/routed-' +
    mode +
    '/route/v1/driving/' +
    coords(from) +
    ';' +
    coords(to) +
    '?overview=full&geometries=geojson&steps=true';
  const r = await fetch(url, {
    signal,
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!r.ok) throw Error('Route unavailable');
  return parseRoad(await r.json(), mode);
}
