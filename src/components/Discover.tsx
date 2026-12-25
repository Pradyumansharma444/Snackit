import {Visual} from './StallMedia';
import { DietSwitch } from './DietSwitch';
import { Choice } from './Choice';
import {
  useState,
  useRef,
  useMemo,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
} from 'react';
import {
  ArrowRight,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  Flame,
  Footprints,
  Heart,
  Navigation,
  Star,
  SlidersHorizontal,
  X,
  Search,
  Clock3,
  Check,
  Store,
  Utensils,
} from 'lucide-react';
import { FoodArtwork, foods, foodKey } from './FoodArtwork';
import { entries, distance, shortName, Actions, Entry, Vendor } from '../model';
import {
  easeWheelSteps,
  isReduced,
  watchMotion,
  smoothScroll,
} from '../lib/motion';
import { Back, Empty, Sheet } from './Shell';

const slides = [
  {
    art: 'pav-hero',
    key: 'vada',
    eyebrow: 'Mumbai street eats',
    title: (
      <>
        Street food,
        <br />
        just a <em>walk</em> away.
      </>
    ),
    button: 'Explore nearby',
  },
  {
    art: 'thali',
    key: 'thali',
    eyebrow: 'Lunch break',
    title: (
      <>
        Homestyle thalis,
        <br />
        close to <em>you.</em>
      </>
    ),
    button: 'Find a thali',
  },
  {
    art: 'chai',
    key: 'chai',
    eyebrow: 'Time for a break',
    title: (
      <>
        A little <em>chai,</em>
        <br />a lot of comfort.
      </>
    ),
    button: 'Find a chai spot',
  },
];
const slideTime = 4200;
function Hero({ a, items }: { a: Actions; items: Entry[] }) {
  const [{ index, previous }, setSlide] = useState({ index: 0, previous: -1 });
  const [dragging, drag] = useState(false);
  const [keyboardFocus, focus] = useState(false);
  const [foreground, updateForeground] = useState(!document.hidden);
  const [auto, rotate] = useState(true);
  const minimal = useSyncExternalStore(watchMotion, isReduced);
  const [visible, show] = useState(true);
  const root = useRef<HTMLElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const lowest = useMemo(() => {
    const prices = new Map<string, number>();
    for (const { item } of items) {
      const key = foodKey(item);
      prices.set(key, Math.min(item.price, prices.get(key) ?? Infinity));
    }
    return prices;
  }, [items]);
  useEffect(() => {
    function update() {
      updateForeground(
        !document.hidden && !document.querySelector('dialog[open]')
      );
    }
    document.addEventListener('visibilitychange', update);
    const dialogs = new MutationObserver(update);
    dialogs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    update();
    const observer = new IntersectionObserver(([entry]) =>
      show(entry.isIntersecting)
    );
    observer.observe(root.current!);
    return () => {
      observer.disconnect();
      dialogs.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const playing =
    auto && !minimal && visible && foreground && !keyboardFocus && !dragging;
  function change(i: number) {
    const next = (i + slides.length) % slides.length;
    setSlide((current) =>
      current.index === next
        ? current
        : { index: next, previous: current.index }
    );
  }
  useEffect(() => {
    if (!playing) return;
    const cycle = window.setTimeout(() => change(index + 1), slideTime);
    return () => clearTimeout(cycle);
  }, [playing, index]);
  function reset() {
    pointer.current = null;
    drag(false);
    root.current?.style.removeProperty('--drag');
    root.current?.removeAttribute('data-drag');
  }
  return (
    <section
      ref={root}
      className="hero"
      aria-roledescription="carousel"
      aria-label="Discover Mumbai"
      onFocus={(e) => focus(e.target.matches('.scene button:focus-visible'))}
      onBlur={() => focus(false)}
      onLostPointerCapture={() => {
        if (pointer.current) reset();
      }}
      onPointerDown={(e) => {
        if (
          !e.isPrimary ||
          e.button !== 0 ||
          (e.target as HTMLElement).closest('button')
        )
          return;
        drag(true);
        pointer.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = pointer.current;
        if (!start || minimal) return;
        const dx = e.clientX - start.x;
        if (Math.abs(e.clientY - start.y) > Math.abs(dx)) return;
        e.currentTarget.dataset.drag = 'true';
        e.currentTarget.style.setProperty('--drag', dx * 0.9 + 'px');
      }}
      onPointerUp={(e) => {
        const start = pointer.current;
        if (!start) return;
        const dx = e.clientX - start.x;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - start.y))
          change(index + (dx < 0 ? 1 : -1));
        reset();
      }}
      onPointerCancel={reset}
    >
      {slides.map((s, i) => {
        const price = lowest.get(s.key);
        const active = i === index;
        return (
          <div
            className={'scene slide-' + i}
            key={s.key}
            data-active={active}
            data-moving={active || i === previous}
            data-position={
              ((i - index + 1 + slides.length) % slides.length) - 1
            }
            inert={!active}
          >
            <div className="sun" />
            <div className="city" />
            <div className="hero-visual" key={s.key}>
              <img
                alt=""
                draggable={false}
                fetchPriority={i === 0 ? 'high' : 'low'}
                src={'/food/' + s.art + '.webp'}
              />
              <svg
                className="hero-rays"
                viewBox="0 0 75 66"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M57 36Q56 39 53 35L38 8Q37 -1 45 3T57 36M39 47Q42 51 35 49L5 36Q0 30 7 29T39 47M65 31Q63 17 66 10T74 11L68 31Z" />
              </svg>
            </div>
            {price !== undefined && (
              <div className="burst">
                <span>From</span>
                <strong>₹{price}</strong>
              </div>
            )}
            <div className="hero-body">
              <span className="kicker">
                <span className="dash" />
                {s.eyebrow}
              </span>
              <h1>{s.title}</h1>
              <button
                className="solid"
                onClick={() =>
                  i
                    ? a.go('/category/' + (i === 1 ? 'Thali' : 'Chai'))
                    : document.getElementById('nearby')?.scrollIntoView({
                        behavior: smoothScroll(),
                      })
                }
              >
                {s.button}
                <ArrowRight size={18} />
              </button>
            </div>
          </div>
        );
      })}
      <div className="slide-pager">
        {slides.map((slide, i) => (
          <button
            key={i}
            aria-label={slide.eyebrow}
            aria-pressed={i === index}
            onClick={() => change(i)}
          >
            <i>
              {i === index && playing && (
                <span style={{ animationDuration: slideTime + 'ms' }} />
              )}
            </i>
          </button>
        ))}
      </div>
      <button
        className="slide-play"
        aria-label={auto ? 'Pause carousel' : 'Play carousel'}
        onClick={() => rotate(!auto)}
      >
        {auto ? (
          <Pause size={13} fill="currentColor" />
        ) : (
          <Play size={13} fill="currentColor" />
        )}
      </button>
      <div className="hero-controls">
        <button aria-label="Previous slide" onClick={() => change(index - 1)}>
          <ChevronLeft />
        </button>
        <button aria-label="Next slide" onClick={() => change(index + 1)}>
          <ChevronRight />
        </button>
      </div>
    </section>
  );
}
export function HeartButton({ v, a }: { v: Vendor; a: Actions }) {
  return (
    <button
      className="heart"
      aria-label={(v.isFavourite ? 'Unsave ' : 'Save ') + shortName(v)}
      aria-pressed={v.isFavourite}
      title={v.isFavourite ? 'Remove saved stall' : 'Save stall'}
      onClick={() => a.save(v)}
    >
      <Heart size={19} fill={v.isFavourite ? 'currentColor' : 'none'} />
    </button>
  );
}
export function Badge({ veg }: { veg: boolean }) {
  return (
    <i
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      role="img"
      className={'veg ' + (veg ? '' : 'nonveg')}
    />
  );
}
function DishCard({
  entry,
  a,
  priority,
}: {
  priority: boolean;
  entry: Entry;
  a: Actions;
}) {
  const { item, vendor: v } = entry;
 const photos=v.media?.filter(i=>i.visible&&i.placement==='dish'&&i.dishId===item.id)||[];
  return (
    <article className="dish-card">
      <button className="card-action" onClick={() => a.dish(entry)}>
        <div className="pic">
          {photos.length?<div className="card-frame" data-frame={photos[0].theme||'plain'}><Visual key={photos[0].id} item={photos[0]} vendor={v.vendorId}/>{photos.length>1&&<span>{photos.length} photos</span>}</div>:<FoodArtwork
            type={item.imageUrl}
            name={item.name}
            priority={priority}
          />}
          <span className="walk">
            <Footprints size={14} />
            {v.walkingMinutes} min
          </span>
          <span className="card-arrow" aria-hidden="true">
            <ArrowRight size={17} />
          </span>
        </div>
        <div className="titleline">
          <Badge veg={item.isVeg} />
          <h3>{item.name}</h3>
          <strong>₹{item.price}</strong>
        </div>
        {item.offerText && <small className="green">{item.offerText}</small>}
        <p>{shortName(v)}</p>
      </button>
      <HeartButton v={v} a={a} />
    </article>
  );
}
export function Cards({ list, a }: { list: Entry[]; a: Actions }) {
  return (
    <div className="cards">
      {list.map((e, i) => (
        <DishCard priority={i < 5} entry={e} a={a} key={e.item.id} />
      ))}
    </div>
  );
}
export function Stalls({ list, a }: { list: Vendor[]; a: Actions }) {
  return (
    <div className="stalls">
      {list.map((v) => (
        <article className="stall" key={v.vendorId}>
          <button className="stall-main" onClick={() => a.store(v)}>
            <FoodArtwork type={v.coverImageUrl} className="store-thumb" />
            <div>
              <h3>{shortName(v)}</h3>
              <p>{v.locality}</p>
              <span className="meta">
                {distance(v)} · {v.walkingMinutes} min walk
              </span>
            </div>
          </button>
          <HeartButton v={v} a={a} />
          <div className="stall-bottom">
            <span className={v.isOpenNow ? 'green' : 'muted'}>
              {v.isOpenNow ? 'Open' : 'Closed'}
            </span>
            {!!v.reputation?.verifiedReviewCount && (
              <span>
                <Star size={14} fill="currentColor" />
                {Number(v.reputation.publicOverallRating).toFixed(1)}
              </span>
            )}
            {v.lowestMenuPrice != null && (
              <span>From ₹{v.lowestMenuPrice}</span>
            )}
            <button onClick={() => a.route(v)}>
              <Navigation size={16} /> Directions
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
function Cravings({ a, choices }: { a: Actions; choices: typeof foods }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (x: number) =>
    ref.current?.scrollBy({
      left: x * ref.current.clientWidth * 0.67,
      behavior: smoothScroll(),
    });
  return (
    <section className="cravings">
      <div className="section-title">
        <h2>What are you craving?</h2>
        <div className="scrollers">
          <button onClick={() => move(-1)} aria-label="Previous categories">
            <ChevronLeft />
          </button>
          <button onClick={() => move(1)} aria-label="More categories">
            <ChevronRight />
          </button>
        </div>
        <button className="see-all" onClick={() => a.go('/menu')}>
          See all <ArrowRight size={17} />
        </button>
      </div>
      <div className="categories" ref={ref}>
        {choices.map((f) => (
          <button
            key={f.key}
            onClick={() => a.go('/category/' + encodeURIComponent(f.label))}
          >
            <img src={'/food/' + f.key + '.webp'} alt="" />
            {f.label}
          </button>
        ))}
      </div>
    </section>
  );
}
const initial = {
  open: false,
  budget: '',
  min: '',
  radius: '',
  rating: false,
  sort: 'popular',
};
type Filters = typeof initial;
function FilterBar({
  a,
  value,
  set,
}: {
  a: Actions;
  value: Filters;
  set: (f: Filters) => void;
}) {
  const [draft, edit] = useState<Filters | null>(null);
  const count = Object.keys(initial).filter(
    (k) => value[k as keyof Filters] !== initial[k as keyof Filters]
  ).length;
  return (
    <div className="filterbar">
      <button aria-pressed={count > 0} onClick={() => edit(value)}>
        <SlidersHorizontal size={16} />
        Filters {count || ''}
      </button>
      <button
        aria-pressed={value.budget === '50'}
        onClick={() =>
          set({ ...value, budget: value.budget === '50' ? '' : '50' })
        }
      >
        Up to ₹50
      </button>
      {a.diet !== 'non_veg' && (
        <button
          aria-pressed={a.diet === 'pure_veg'}
          onClick={() =>
            a.chooseDiet(a.diet === 'pure_veg' ? 'veg' : 'pure_veg')
          }
        >
          Pure veg stalls
        </button>
      )}
      <button
        aria-pressed={value.open}
        onClick={() => set({ ...value, open: !value.open })}
      >
        <Clock3 size={16} />
        Open now
      </button>
      {count > 0 && (
        <button onClick={() => set(initial)}>
          Reset <X size={15} />
        </button>
      )}
      {draft && (
        <Sheet title="Filters" close={() => edit(null)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              set(draft);
              edit(null);
            }}
          >
            <label>
              Sort by
              <Choice
                value={draft.sort}
                onChange={(e) => edit({ ...draft, sort: e.target.value })}
              >
                <option value="popular">Popularity</option>
                <option value="distance">Nearest first</option>
                <option value="price">Lowest price</option>
                <option value="rating">Top rated</option>
              </Choice>
            </label>
            <div className="duo">
              <label>
                Min price (₹)
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={draft.budget || undefined}
                  placeholder="0"
                  value={draft.min}
                  onChange={(e) => edit({ ...draft, min: e.target.value })}
                />
              </label>
              <label>
                Max price (₹)
                <input
                  type="number"
                  inputMode="numeric"
                  min={draft.min || 0}
                  placeholder="Any"
                  value={draft.budget}
                  onChange={(e) => edit({ ...draft, budget: e.target.value })}
                />
              </label>
            </div>
            <label>
              Distance
              <Choice
                value={draft.radius}
                onChange={(e) => edit({ ...draft, radius: e.target.value })}
              >
                <option value="">Any distance</option>
                {[0.5, 1, 2, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    Within {n} km
                  </option>
                ))}
              </Choice>
            </label>
            {(['open', 'rating'] as const).map((k, i) => (
              <label className="tick" key={k}>
                <input
                  type="checkbox"
                  checked={draft[k]}
                  onChange={() => edit({ ...draft, [k]: !draft[k] })}
                />
                {['Open now', 'Rated 4 and above'][i]}
              </label>
            ))}
            <div className="duo">
              <button
                className="outline"
                type="button"
                onClick={() => edit(initial)}
              >
                Reset
              </button>
              <button className="solid">
                Apply filters <Check size={17} />
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </div>
  );
}
export function Discover({
  a,
  vendors,
  page,
  category = '',
  query,
  setQuery,
}: {
  a: Actions;
  vendors: Vendor[];
  page: string;
  category?: string;
  query: string;
  setQuery: (v: string) => void;
}) {
  const [filters, set] = useState<Filters>(
      () => history.state?.filters ?? initial
    ),
    [places, showPlaces] = useState<boolean>(
      () => history.state?.places ?? false
    );
  useEffect(easeWheelSteps, []);
  const home = page === 'home',
    search = page === 'search';
  const cat = foods.find(
    (f) => f.label.toLowerCase() === category.toLowerCase()
  );
  const categoryBar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = categoryBar.current;
    const selected = bar?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!bar || !selected || bar.scrollWidth <= bar.clientWidth) return;
    // Position the active chip without changing the restored vertical scroll.
    const item = selected.getBoundingClientRect();
    bar.scrollLeft +=
      item.left -
      bar.getBoundingClientRect().left -
      (bar.clientWidth - item.width) / 2;
  }, [cat]);
  const all = useMemo(() => entries(vendors), [vendors]);
  const choices =
    a.diet === 'all'
      ? foods
      : foods.filter((f) => all.some((e) => f.match.test(e.item.name)));
  const hasNearby = all.some((e) => e.vendor.distanceKm <= 5);
  const q = search ? query.trim().toLowerCase() : '';
  const items = useMemo(() => {
    const f = filters;
    const match = (s: string) => s.toLowerCase().includes(q);
    const dishSearch = !!q && all.some((e) => match(e.item.name));
    const filtered = all.filter(({ item: i, vendor: v }) => {
      if (home && hasNearby && !f.radius && v.distanceKm > 5) return false;
      if (
        category &&
        category !== 'all' &&
        !(cat
          ? cat.match.test(i.name)
          : [i.name, i.category].some((s) =>
              s.toLowerCase().includes(category.toLowerCase())
            ))
      )
        return false;
      if (
        dishSearch
          ? !match(i.name)
          : q &&
            ![
              i.description,
              i.category,
              v.businessName,
              v.locality,
              v.address,
              v.cuisine,
            ].some(match)
      )
        return false;
      return (
        (!f.open || v.isOpenNow) &&
        (!f.rating || (v.reputation?.publicOverallRating || 0) >= 4) &&
        (!f.radius || v.distanceKm <= +f.radius) &&
        (!f.min || i.price >= +f.min) &&
        (!f.budget || i.price <= +f.budget)
      );
    });
    function rank({ vendor: v, item }: Entry) {
      const reviews = v.reputation?.verifiedReviewCount || 0;
      const quality =
        (((v.reputation?.publicOverallRating || 0) - 3.5) * reviews) /
        (reviews + 8);
      return (
        (v.isOpenNow ? 4 : 0) +
        quality * 2 +
        Math.log1p(item.searchSelectCount || 0) -
        2 * Math.log1p(v.distanceKm)
      );
    }
    filtered.sort((x, y) =>
      f.sort === 'price'
        ? x.item.price - y.item.price
        : f.sort === 'rating'
          ? (y.vendor.reputation?.publicOverallRating || 0) -
            (x.vendor.reputation?.publicOverallRating || 0)
          : f.sort === 'distance'
            ? x.vendor.distanceKm - y.vendor.distanceKm
            : Number(match(y.item.name)) - Number(match(x.item.name)) ||
              rank(y) - rank(x)
    );
    if (!home || f.sort !== 'popular' || a.diet !== 'all') return filtered;
    // Keep the first row varied while preserving the ranking within each group.
    const shown = new Set<string>();
    const first: Entry[] = [];
    for (const key of [
      'vada',
      'biryani',
      'dosa',
      'chaat',
      'thali',
      'chai',
      'frankie',
      'sandwich',
      'samosa',
    ]) {
      const group = filtered.filter((e) => foodKey(e.item) === key);
      const pick = group.find((e) => !shown.has(e.vendor.vendorId)) ?? group[0];
      if (pick) {
        first.push(pick);
        shown.add(pick.vendor.vendorId);
      }
    }
    return [...first, ...filtered.filter((e) => !first.includes(e))];
  }, [filters, all, q, cat, category, home, hasNearby, a.diet]);
  const stalls = Array.from(new Set(items.map((e) => e.vendor)));
  const [limit, setLimit] = useState(() => (window.innerWidth <= 900 ? 6 : 5));
  useEffect(() => {
    const screen = matchMedia('(max-width:900px)');
    function change() {
      setLimit(screen.matches ? 6 : 5);
    }
    screen.addEventListener('change', change);
    return () => screen.removeEventListener('change', change);
  }, []);
  const [more, expand] = useState<boolean>(() => history.state?.more ?? false);
  useEffect(() => {
    history.replaceState({ ...history.state, filters, more, places }, '');
  }, [filters, more, places]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (search && !history.state?.y) input.current?.focus();
  }, [search]);
  return (
    <div className="wrap discover">
      {home ? (
        <>
          {!hasNearby && all.length > 0 && (
            <p className="area-note">
              No stalls within 5 km of your location. Showing Mumbai listings.
            </p>
          )}
          <DietSwitch a={a} />
          {a.diet !== 'all' && items.length > 0 && (
            <div className="diet-feature">
              <div>
                <small>
                  {a.diet === 'non_veg' ? 'Non-veg' : 'Veg'} · Top pick
                </small>
                <h2>{items[0].item.name}</h2>
                <p>
                  {shortName(items[0].vendor)} · {distance(items[0].vendor)}
                </p>
                <button className="solid" onClick={() => a.dish(items[0])}>
                  View dish · ₹{items[0].item.price}
                  <ArrowRight size={17} />
                </button>
              </div>
              <FoodArtwork
                type={items[0].item.imageUrl}
                name={items[0].item.name}
                className="diet-cover"
                priority
              />
            </div>
          )}
          {a.diet === 'all' && (
            <Hero
              a={a}
              items={
                hasNearby ? all.filter((e) => e.vendor.distanceKm <= 5) : all
              }
            />
          )}
          {choices.length > 1 && <Cravings a={a} choices={choices} />}
        </>
      ) : (
        <>
          <Back
            a={a}
            title={
              search
                ? 'Search'
                : category && category !== 'all'
                  ? category
                  : 'Explore food'
            }
          />
          <DietSwitch a={a} />
          {search ? (
            <div className="searchfield">
              <Search />
              <input
                ref={input}
                value={query}
                placeholder="Search dishes, stalls or areas"
                aria-label="Search dishes, stalls or areas"
                enterKeyHint="search"
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery('');
                    input.current?.focus();
                  }}
                >
                  <X />
                </button>
              )}
            </div>
          ) : (
            <div className="cat-tabs" ref={categoryBar}>
              <button
                aria-pressed={!category || category === 'all'}
                onClick={() => a.go('/menu')}
              >
                All
              </button>
              {choices.map((f) => (
                <button
                  key={f.key}
                  aria-pressed={cat === f}
                  onClick={() =>
                    a.go('/category/' + encodeURIComponent(f.label))
                  }
                >
                  <img alt="" src={'/food/' + f.key + '.webp'} />
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <section className="popular" id="nearby">
        <div className="section-title">
          {home ? (
            <h2>
              {hasNearby ? 'Popular near you' : 'Popular in Mumbai'}{' '}
              <Flame size={26} fill="#ff5b23" stroke="#ff5b23" />
            </h2>
          ) : (
            <div className="switch">
              <button aria-pressed={!places} onClick={() => showPlaces(false)}>
                <Utensils size={17} />
                Dishes ({items.length})
              </button>
              <button aria-pressed={places} onClick={() => showPlaces(true)}>
                <Store size={17} />
                Stalls ({stalls.length})
              </button>
            </div>
          )}
          <FilterBar a={a} value={filters} set={set} />
        </div>
        {!items.length ? (
          <Empty
            title={
              a.diet === 'non_veg' && !all.length
                ? 'No non-veg dishes available yet'
                : 'No matches here'
            }
            note={
              a.diet === 'non_veg' && !all.length
                ? 'No available items are marked non-veg. Try All food or check back later.'
                : 'Try another dish or change your filters.'
            }
            action="Show all dishes"
            onClick={() => {
              set(initial);
              a.chooseDiet('all');
              setQuery('');
              if (category) a.go('/menu');
            }}
          />
        ) : places ? (
          <Stalls list={stalls} a={a} />
        ) : (
          <Cards list={home && !more ? items.slice(0, limit) : items} a={a} />
        )}
        {home && items.length > limit && (
          <button className="outline more" onClick={() => expand(!more)}>
            {more ? 'Show fewer' : 'See all ' + items.length + ' dishes'}
            <ArrowRight size={17} />
          </button>
        )}
      </section>
      {home && stalls.length > 0 && (
        <section>
          <div className="section-title">
            <h2>Local stalls</h2>
            <button className="see-all" onClick={() => a.go('/saved')}>
              <Heart size={16} /> Saved
            </button>
          </div>
          <Stalls
            a={a}
            list={stalls.slice().sort((x, y) => x.distanceKm - y.distanceKm)}
          />
        </section>
      )}
    </div>
  );
}
