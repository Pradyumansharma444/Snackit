import { importLibrary, setOptions } from '@googlemaps/js-api-loader';
import { validPoint, type Point, type Travel, type Road } from './directions';

const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
export const useGoogleMaps = !!key && !/^(YOUR_|REPLACE_|<)/i.test(key);
if (useGoogleMaps)
  setOptions({
    key,
    v: 'weekly',
    region: 'IN',
    language: 'en',
    authReferrerPolicy: 'origin',
  });

export const loadMap = () =>
  Promise.all([importLibrary('maps'), importLibrary('marker')]);

export async function googleRoad(
  from: Point,
  to: Point,
  mode: Travel,
  signal: AbortSignal
): Promise<Road> {
  const { Route } = await importLibrary('routes');
  signal.throwIfAborted();
  const driving = mode === 'car';
  const { routes } = await Route.computeRoutes({
    origin: { lat: from.lat, lng: from.lng },
    destination: to,
    travelMode: driving ? 'DRIVING' : 'WALKING',
    fields: [
      'path',
      'distanceMeters',
      'durationMillis',
      'legs',
      'warnings',
      ...(driving ? ['speedPaths'] : []),
    ],
    ...(driving
      ? {
          routingPreference: 'TRAFFIC_AWARE' as const,
          extraComputations: ['TRAFFIC_ON_POLYLINE' as const],
        }
      : {}),
  });
  signal.throwIfAborted();
  const route = routes?.[0];
  const coords = ({ lat, lng }: Point) => ({ lat, lng });
  const line = route?.path?.map(coords);
  if (
    !route ||
    !line ||
    line.length < 2 ||
    !line.every(validPoint) ||
    route.distanceMeters == null ||
    route.durationMillis == null
  )
    throw Error('No valid route');
  return {
    line,
    meters: route.distanceMeters,
    minutes: Math.max(1, Math.round(route.durationMillis / 60000)),
    steps: (route.legs?.[0]?.steps || []).map((s) => ({
      text: s.instructions || 'Continue',
      meters: s.distanceMeters,
    })),
    warnings: route.warnings || [],
    traffic: driving
      ? route.speedPaths
          ?.filter((s) => s.speed === 'SLOW' || s.speed === 'TRAFFIC_JAM')
          .map((s) => ({
            line: s.path.map(coords),
            jam: s.speed === 'TRAFFIC_JAM',
          }))
      : undefined,
  };
}
