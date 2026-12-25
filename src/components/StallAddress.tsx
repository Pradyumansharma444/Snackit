import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { MapPin } from 'lucide-react';
import { importLibrary } from '@googlemaps/js-api-loader';
import { locations } from '../model';
import { separation, type Point } from '../utils/directions';
import { useGoogleMaps } from '../utils/googleDirections';
import { StallLocation } from './StallLocation';

type Place = { address: string; locality: string; point: Point };
type Row = { title: string; detail: string; resolve: () => Promise<Place> };
async function timed<T>(work: Promise<T>) {
  let id: number | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        id = window.setTimeout(
          () => reject(Error('Address lookup timed out')),
          9000
        );
      }),
    ]);
  } finally {
    clearTimeout(id);
  }
}
function area(parts: { types: string[]; name: string }[]) {
  for (const t of [
    'sublocality_level_1',
    'sublocality',
    'neighborhood',
    'locality',
    'administrative_area_level_2',
  ]) {
    const p = parts.find((x) => x.types.includes(t));
    if (p) return p.name;
  }
  return '';
}
const local = locations.map((p) => ({
  title: p.label,
  detail: p.area,
  resolve: async () => ({
    address: p.label,
    locality: p.area,
    point: { lat: p.lat, lng: p.lng },
  }),
}));
async function reverse(point: Point) {
  if (!useGoogleMaps) throw Error();
  const { Geocoder } = await importLibrary('geocoding');
  const { results } = await new Geocoder().geocode({ location: point });
  const r = results[0];
  return {
    address: r.formatted_address,
    locality: area(
      r.address_components.map((c) => ({ types: c.types, name: c.long_name }))
    ),
  };
}
export function StallAddress({
  active = true,
  initialAddress = '',
  initialArea = '',
  onPending,
  ...props
}: ComponentProps<typeof StallLocation> & {
  active?: boolean;
  initialAddress?: string;
  initialArea?: string;
  onPending: (value: boolean) => void;
}) {
  const [address, setAddress] = useState(initialAddress),
    [locality, setLocality] = useState(initialArea);
  const [target, move] = useState<Point>(),
    [rows, list] = useState<Row[]>([]),
    [index, pick] = useState(-1);
  const [note, tell] = useState(''),
    [query, search] = useState('');
  const version = useRef(0),
    session = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const typed = useRef(false);
  const last = useRef<Point | null>(props.pin);
  const edit = () => {
    onPending(false);
    version.current++;
    list([]);
    pick(-1);
    tell('');
    search('');
  };
  useEffect(() => {
    if (!active) edit();
    return () => {
      version.current++;
    };
  }, [active]);
  useEffect(() => {
    if (!active || query.length < 3) return;
    const n = version.current;
    const matches = local.filter((r) =>
      (r.title + ' ' + r.detail).toLowerCase().includes(query.toLowerCase())
    );
    const timer = setTimeout(async () => {
      if (version.current !== n) return;
      list(matches);
      try {
        if (!useGoogleMaps) throw Error();
        const { AutocompleteSuggestion, AutocompleteSessionToken } =
          await importLibrary('places');
        if (version.current !== n) return;
        session.current ??= new AutocompleteSessionToken();
        const { suggestions } =
          await AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: query,
            includedRegionCodes: ['in'],
            locationBias: {
              center: target || { lat: props.place.lat, lng: props.place.lng },
              radius: 30000,
            },
            sessionToken: session.current,
          });
        if (n !== version.current) return;
        const choices: Row[] = [];
        for (const s of suggestions) {
          const prediction = s.placePrediction;
          if (!prediction) continue;
          choices.push({
            title: prediction.mainText?.text || prediction.text.text,
            detail: prediction.secondaryText?.text || '',
            resolve: async () => {
              const place = prediction.toPlace();
              await place.fetchFields({
                fields: ['formattedAddress', 'addressComponents', 'location'],
              });
              if (!place.location) throw Error();
              return {
                point: place.location.toJSON(),
                address: place.formattedAddress || prediction.text.text,
                locality: area(
                  (place.addressComponents || []).map((c) => ({
                    types: c.types,
                    name: c.longText || '',
                  }))
                ),
              };
            },
          });
        }
        list(choices.length ? choices : matches);
        pick(-1);
        if (!choices.length && !matches.length)
          tell('No suggestions. Enter your address and confirm the map pin.');
      } catch {
        if (n === version.current && !matches.length)
          tell(
            'Street suggestions unavailable. Enter the address and confirm your pin.'
          );
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, active]);
  function fill(a: string, l: string) {
    setAddress(a.slice(0, 350));
    setLocality(l.slice(0, 120));
    typed.current = false;
  }
  async function choose(row: Row) {
    edit();
    session.current = null;
    const n = version.current;
    props.update(null);
    onPending(true);
    tell('Finding address…');
    try {
      const result = await timed(row.resolve());
      if (n !== version.current) return;
      last.current = result.point;
      fill(result.address, result.locality);
      move(result.point);
      tell('Check the address and confirm the pin at your counter.');
    } catch {
      if (n === version.current)
        tell('Could not locate that address. Position the pin manually.');
    } finally {
      if (n === version.current) onPending(false);
    }
  }
  async function fromPin(p: Point, gps: boolean) {
    if (
      !gps &&
      address &&
      locality &&
      (typed.current || (last.current && separation(last.current, p) < 8))
    )
      return;
    last.current = p;
    edit();
    const n = version.current;
    onPending(true);
    tell('Finding street address…');
    try {
      const data = await timed(reverse(p));
      if (n !== version.current) return;
      fill(
        !gps && typed.current && address ? address : data.address,
        !gps && typed.current && locality ? locality : data.locality
      );
      tell('Check the address and add your stall number if needed.');
    } catch {
      if (n !== version.current) return;
      const nearby = locations.find((l) => separation(l, p) < 350);
      if (nearby && !typed.current) {
        fill(nearby.label, nearby.area);
        tell('Approximate area only. Add your street and stall number.');
      } else
        tell(
          'Street address unavailable. Enter it manually and check the pin.'
        );
    } finally {
      if (n === version.current) onPending(false);
    }
  }
  return (
    <>
      <div
        className="stall-address"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget) && query) edit();
        }}
      >
        <label>
          Stall address
          <input
            name="address"
            autoComplete="off"
            placeholder="Stall number, street and landmark"
            maxLength={350}
            required
            role="combobox"
            aria-expanded={!!rows.length}
            aria-controls="stall-places"
            aria-autocomplete="list"
            aria-activedescendant={index >= 0 ? 'place-' + index : undefined}
            value={address}
            onChange={(e) => {
              edit();
              typed.current = true;
              setAddress(e.target.value);
              search(e.target.value.trim());
              props.update(null);
            }}
            onKeyDown={(e) => {
              if (!rows.length) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                edit();
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                pick(
                  index < 0
                    ? e.key === 'ArrowDown'
                      ? 0
                      : rows.length - 1
                    : (index + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) %
                        rows.length
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                void choose(rows[Math.max(index, 0)]);
              }
            }}
          />
        </label>
        {!!rows.length && (
          <div
            className="address-options"
            role="listbox"
            id="stall-places"
            aria-label="Suggested addresses"
          >
            {rows.map((r, i) => (
              <button
                type="button"
                key={i}
                id={'place-' + i}
                role="option"
                aria-selected={i === index}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => void choose(r)}
              >
                <MapPin size={18} />
                <span>
                  {r.title}
                  <small>{r.detail}</small>
                </span>
              </button>
            ))}
            {!local.includes(rows[0]) && <small>Google Maps</small>}
          </div>
        )}
      </div>
      <label>
        Locality
        <input
          name="locality"
          maxLength={120}
          required
          placeholder={props.place.area}
          value={locality}
          onChange={(e) => {
            edit();
            typed.current = true;
            setLocality(e.target.value);
          }}
        />
      </label>
      {note && <small role="status">{note}</small>}
      {active && (
        <StallLocation
          {...props}
          target={target}
          lookup={fromPin}
          automatic={!address && !locality && !props.pin}
        />
      )}
    </>
  );
}
