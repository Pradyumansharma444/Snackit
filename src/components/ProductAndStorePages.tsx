import {splitDetails} from '../utils/dishDetails';
import { DietSwitch } from './DietSwitch';
import { Showcase,Visual } from './StallMedia';
import { Choice } from './Choice';
import { useState, useEffect, lazy, Suspense, FormEvent } from 'react';
import {
  BadgeCheck,
  Clock,
  ArrowRight,
  MapPin,
  Footprints,
  Navigation,
  ScanLine,
  Star,
  MessageCircle,
  Flag,
} from 'lucide-react';
import { Actions, Vendor, entries, distance } from '../model';
import {
  AppRouteMatch,
  findProductWithVendor,
  isMenuTimestampOutdated,
} from '../utils/platformLogic';
import { Back, Sheet, Empty } from './Shell';
import { Cards, HeartButton, Badge } from './Discover';
import { isReduced } from '../lib/motion';
import { FoodArtwork, foodKey, foods } from './FoodArtwork';
import { post } from '../lib/api';
const Directions = lazy(() => import('./DiscoveryMap'));
const topics = ['hygiene', 'pricing', 'food quality', 'behaviour', 'other'];
export function Feedback({
  v,
  close,
  refresh,
  report = false,
}: {
  v: Vendor;
  close: () => void;
  refresh: () => void;
  report?: boolean;
}) {
  const previous = v.customerEligibility?.existingReview;
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [success, done] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    wait(true);
    fail('');
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const result = await post(report ? 'complaints' : 'reviews', {
        vendorId: v.vendorId,
        ...data,
      });
      done(
        report
          ? 'Report submitted. Reference ' +
              result.complaint.complaintCode +
              (result.aiIntel?.customerAdvice
                ? ' · ' + result.aiIntel.customerAdvice
                : '')
          : 'Your review has been submitted.'
      );
      refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet
      title={
        report ? 'Report an issue' : previous ? 'Edit review' : 'Write a review'
      }
      close={close}
    >
      {success ? (
        <div className="stack">
          <p>{success}</p>
          <button className="solid" onClick={close}>
            Done
          </button>
        </div>
      ) : (
        <form className="form" onSubmit={submit}>
          <b>{v.businessName}</b>
          {report ? (
            <>
              <label>
                What went wrong?
                <Choice name="category">
                  {topics.map((t) => (
                    <option key={t} value={t}>
                      {t[0].toUpperCase() + t.slice(1)}
                    </option>
                  ))}
                </Choice>
              </label>
              <label>
                Subject
                <input name="title" required maxLength={100} />
              </label>
            </>
          ) : (
            <div className="duo">
              {['Taste', 'Cleanliness', 'Service', 'Value'].map((t) => {
                const k = t.toLowerCase() + 'Rating';
                return (
                  <label key={t}>
                    {t}
                    <Choice
                      name={k}
                      required
                      defaultValue={previous?.[k] || ''}
                    >
                      <option value="" disabled>
                        Rate
                      </option>
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} / 5
                        </option>
                      ))}
                    </Choice>
                  </label>
                );
              })}
            </div>
          )}
          <label>
            {report ? 'Tell us what happened' : 'Your experience'}
            <textarea
              name={report ? 'description' : 'reviewText'}
              minLength={report ? 10 : 5}
              maxLength={2000}
              required
              defaultValue={report ? '' : previous?.reviewText}
            />
          </label>
          <label>
            Photo link (optional)
            <input
              type="url"
              name={report ? 'evidencePhotoUrl' : 'photoUrl'}
              defaultValue={report ? '' : previous?.photoUrl}
              placeholder="https://…"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="solid">
            {busy ? 'Sending…' : report ? 'Send report' : 'Submit review'}
          </button>
        </form>
      )}
    </Sheet>
  );
}
function DishIntro({ name, imageUrl }: { name: string; imageUrl: string }) {
  const [shown, show] = useState(!isReduced());
  useEffect(() => {
    if (!shown) return;
    // Also release the overlay if a browser cancels its CSS animation.
    const fallback = window.setTimeout(() => show(false), 900);
    return () => clearTimeout(fallback);
  }, [shown]);
  if (!shown) return null;
  const key = foodKey({ name, imageUrl });
  const src = foods.some((f) => f.key === key)
    ? '/food/' + key + '.webp'
    : null;
  return (
    <div
      className="dish-intro"
      role="status"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) show(false);
      }}
    >
      <div className="dish-stage" aria-hidden="true">
        <svg width="124" height="124" viewBox="0 0 124 124" fill="none">
          <circle cx="62" cy="62" r="52" fill="var(--plate)" />
          <circle
            className="dish-trace"
            cx="62"
            cy="62"
            r="52"
            stroke="var(--primary)"
            strokeWidth="3.5"
            strokeLinecap="round"
            pathLength="100"
            transform="rotate(-90 62 62)"
          />
          <path
            className="spark"
            fill="#ffb421"
            d="M108 4Q108 17 121 17Q108 17 108 30Q108 17 95 17Q108 17 108 4M14 86Q14 96 24 96Q14 96 14 106Q14 96 4 96Q14 96 14 86"
          />
        </svg>
        {src ? (
          <img src={src} alt="" />
        ) : (
          <FoodArtwork
            name={name}
            type={imageUrl}
            className="rounded-full"
            priority
          />
        )}
      </div>
      <p>Opening dish</p>
      <strong>{name}</strong>
    </div>
  );
}
export default function Details({
  route,
  a,
  vendors,
  showDish,
}: {
  route: AppRouteMatch;
  showDish: boolean;
  a: Actions;
  vendors: Vendor[];
}) {
  const [cat, set] = useState('All'),
    [feedback, open] = useState('');
  const found =
    route.page === 'product'
      ? findProductWithVendor(vendors, route.productId)
      : null;
  const v: Vendor | undefined =
    found?.vendor ??
    ('storeId' in route
      ? vendors.find((s) => s.vendorId === route.storeId)
      : undefined);
  if (!v)
    return (
      <Empty
        title="This listing is unavailable"
        note={
          a.sample
            ? 'Connect to live menus to check this listing.'
            : 'It may have been removed.'
        }
        action="Explore dishes"
        onClick={() => a.go('/menu')}
      />
    );
  if (route.page === 'store_route')
    return (
      <Suspense fallback={<div className="loading">Loading directions…</div>}>
        <Directions a={a} v={v} vendors={vendors} />
      </Suspense>
    );
  const product = found?.product,
    canReview = v.customerEligibility?.hasVerifiedVisit;
  const cats = ['All', ...new Set(v.menuItems.map((m) => m.category))];
  const items = found
    ? found.relatedProducts.filter((e) => e.item.isAvailable)
    : entries([v]).filter((e) => cat === 'All' || e.item.category === cat);
  const info=splitDetails(product?.description||'');
  const rating = v.reputation;
  function show(type: string) {
    if (!a.identity) return a.login();
    open(type);
  }
  return (
    <div className="wrap subpage details">
      {product && showDish && (
        <DishIntro name={product.name} imageUrl={product.imageUrl} />
      )}
      <Back a={a} title={product ? 'Dish details' : 'Stall details'} />
      <section className="detail-hero">
        <div className="detail-art">
          <Showcase
            items={product ? v.media?.filter(m=>m.dishId===product.id) : v.media}
            vendor={v.vendorId}
            placement={product?'dish':'header'}
          >
            <FoodArtwork
              type={product?.imageUrl || v.coverImageUrl}
              name={product?.name || ''}
              priority
            />
          </Showcase>
          <HeartButton v={v} a={a} />
        </div>
        <div className="detail-copy">
          <div className="inline-actions">
            <span className="tag">
              <Badge veg={product?.isVeg ?? v.isPureVeg} />
              {product
                ? product.isVeg
                  ? 'Veg'
                  : 'Non-veg'
                : v.isPureVeg
                  ? 'Pure veg'
                  : 'Mixed menu'}
            </span>
            <span className="tag">
              <Footprints size={16} />
              {v.walkingMinutes} min · {distance(v)}
            </span>
            {v.documentVerificationStatus === 'verified' && (
              <span className="tag green">
                <BadgeCheck size={16} />
                Verified
              </span>
            )}
          </div>
          <h2>{product?.name || v.businessName}</h2>
          {product && (
            <strong className="price">
              ₹{product.price} {!product.isAvailable && ' · Unavailable'}
            </strong>
          )}
          {product&&<div className="dish-spec"><span className="tag">{product.category}</span>{product.offerText&&<strong className="green">{product.offerText}</strong>}</div>}
          <p style={{whiteSpace:'pre-line',overflowWrap:'anywhere'}}>{product?.description?info.description:v.description}</p>
          {product&&Object.keys(info.values).length>0&&<dl className="dish-attributes">{Object.entries(info.values).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}
          {!product && (
            <Showcase items={v.media} vendor={v.vendorId} placement="bio" />
          )}
          {product ? (
            <button className="text-btn" onClick={() => a.store(v)}>
              {v.businessName} <ArrowRight size={17} />
            </button>
          ) : (
            <>
              <p className="with-icon">
                <MapPin size={17} />
                {v.address}
              </p>
              <p className="with-icon">
                <Clock size={17} />
                {v.isOpenNow ? 'Open' : 'Closed'} · {v.openingTime} –{' '}
                {v.closingTime}
              </p>
            </>
          )}
          {v.customerWarningBanner && (
            <div role="alert">{v.customerWarningBanner}</div>
          )}
          <div className="inline-actions">
            <button className="solid" onClick={() => a.route(v)}>
              <Navigation size={18} />
              Directions
            </button>
            {product ? (
              <button className="outline" onClick={() => a.store(v)}>
                Full menu <ArrowRight size={16} />
              </button>
            ) : (
              <button className="outline" onClick={() => a.checkIn(v)}>
                <ScanLine size={18} />
                Check in
              </button>
            )}
          </div>
        </div>
      </section>
      <section>
        <div className="section-title">
          <h2>{product ? 'You might also like' : 'Menu'}</h2>
          {!product &&
            v.menuLastUpdatedAt &&
            isMenuTimestampOutdated(v.menuLastUpdatedAt).isOutdated && (
              <span className="muted">
                Prices may have changed. Check at the counter.
              </span>
            )}
        </div>
        {!product && (
          <DietSwitch
            a={{
              ...a,
              chooseDiet: (value) => {
                set('All');
                a.chooseDiet(value);
              },
            }}
          />
        )}
        {!product && cats.length > 2 && (
          <div className="cat-tabs">
            {cats.map((c) => (
              <button key={c} onClick={() => set(c)} aria-pressed={cat === c}>
                {c}
              </button>
            ))}
          </div>
        )}
        {items.length ? (
          <Cards a={a} list={items} />
        ) : (
          <p className="muted">No other dishes available right now.</p>
        )}
      </section>
      {!product && (
        <Showcase items={v.media} vendor={v.vendorId} placement="reviews" />
      )}
      <section className="panel">
        <div className="section-title">
          <h2>Stall reviews</h2>
          {!!rating?.verifiedReviewCount && (
            <strong className="tag green">
              <Star size={16} />
              {rating.publicOverallRating.toFixed(1)} ·{' '}
              {rating.verifiedReviewCount} reviews · Cleanliness{' '}
              {rating.customerObservedCleanlinessAvg.toFixed(1)}/5
            </strong>
          )}
        </div>
        {v.reviews?.map((r) => (
          <div className="activity" key={r.id}>
            <b>
              {r.customerName} · {r.overallRating}/5
            </b>
            <p>{r.reviewText}</p>
            {r.vendorReply && <small>Stall reply · {r.vendorReply}</small>}
          </div>
        ))}
        {!canReview && (
          <p className="muted">
            Check in at the stall to leave a verified review.
          </p>
        )}
        <div className="inline-actions">
          <button
            className="outline"
            onClick={() => (canReview ? show('review') : a.checkIn(v))}
          >
            <MessageCircle size={16} />
            {canReview
              ? v.customerEligibility?.existingReview
                ? 'Edit review'
                : 'Write a review'
              : 'Check in to review'}
          </button>
          <button
            className="outline"
            onClick={() =>
              a.sample || !a.identity?.customerId
                ? a.go('/help')
                : show('report')
            }
          >
            <Flag size={16} />
            Report an issue
          </button>
        </div>
      </section>
      {!product&&v.media?.some(i=>i.visible&&i.placement==='reel')&&<section className="stall-reels"><h2>Reels from the stall</h2><p>Posted by {v.businessName}</p><div>{v.media.filter(i=>i.visible&&i.placement==='reel').map(i=><figure key={i.id}><Visual item={i} vendor={v.vendorId}/><figcaption>{i.caption}</figcaption></figure>)}</div></section>}
      {feedback && (
        <Feedback
          v={v}
          report={feedback === 'report'}
          close={() => open('')}
          refresh={a.refresh}
        />
      )}
    </div>
  );
}
