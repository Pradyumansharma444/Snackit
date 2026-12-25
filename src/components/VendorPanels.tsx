import { useState, type FormEvent } from 'react';
import {
  Plus,
  Copy,
  Pencil,
  Trash2,
  Search,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import {specifics,splitDetails,joinDetails} from '../utils/dishDetails';
import {DishPhotos} from './DishPhotos';
import {Visual} from './StallMedia';
import { Choice } from './Choice';
import { FoodArtwork, foodKey } from './FoodArtwork';
import { StallAddress } from './StallAddress';
import {
  type PanelProps,
  type Dish,
  categories,
  documents,
  listing,
  dateLabel,
} from './vendorModel';
import { Sheet } from './Shell';
import type { Point } from '../utils/directions';
function values(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<
    string,
    string
  >;
}
export function VendorMenu({
  data,
  busy,
  save,
  adding,
}: PanelProps & { adding: boolean }) {
  const items = data.menuItems;
  const [uploading,setUploading]=useState(false);
  const [term, search] = useState('');
  const [category, choose] = useState('');
  const [editor, edit] = useState<Dish | 'new' | null>(adding ? 'new' : null);
  const [deleting, remove] = useState<Dish | null>(null);
  const [copy, duplicate] = useState<Dish | null>(null);
  const [stock, filter] = useState('all'),
    [sort, order] = useState('recent');
  const [custom, customize] = useState(false);
  const current = editor === 'new' ? copy : editor;
 const info=splitDetails(current?.description||'');
 const [lengthError,reportLength]=useState(false);
  const groups = Array.from(new Set(items.map((i) => i.category)));
  const matches = items
    .filter(
      (i) =>
        stock === 'all' ||
        (stock === 'available' && i.isAvailable) ||
        (stock === 'sold' && !i.isAvailable) ||
        (stock === 'offers' && i.offerText) ||
        (stock === 'veg' && i.isVeg) ||
        (stock === 'non_veg' && i.isVeg === false)
    )
    .sort((a, b) =>
      sort === 'price'
        ? a.price - b.price
        : sort === 'popular'
          ? b.searchSelectCount - a.searchSelectCount
          : sort === 'name'
            ? a.name.localeCompare(b.name)
            : b.id - a.id
    )
    .filter(
      (i) =>
        (!category || i.category === category) &&
        (i.name + ' ' + i.category)
          .toLowerCase()
          .includes(term.trim().toLowerCase())
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    const {
      name,
      price,
      category,
      description,
      offerText,
      isVeg,
      isAvailable,
    } = values(e);
    if (!name.trim()||uploading) return;
    const full=joinDetails(description,Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>);
    reportLength(full.length>1200);
    if(full.length>1200)return;
    const gallery=JSON.parse(String(new FormData(e.currentTarget).get('gallery')));
    const ok = await save(
      editor !== 'new' && current ? 'menu/' + current.id : 'menu',
      {
        name,gallery,
        category: custom
          ? String(new FormData(e.currentTarget).get('customCategory'))
          : category,
        price: Number(price),
        description: full || undefined,
        offerText: offerText.trim() || null,
        isVeg: isVeg === 'veg',
        isAvailable: !!isAvailable,
        ...(editor === 'new'
          ? { imageUrl: foodKey({ name, imageUrl: '' }) }
          : {}),
      },
      editor !== 'new' ? 'Dish updated' : 'Dish added',
      editor !== 'new' ? 'PUT' : 'POST'
    );
    if (ok) {
      edit(null);
      duplicate(null);
      filter('all');
      customize(false);
      choose('');
      search('');
    }
  }
  if (editor)
    return (
      <form className="dish-editor" onSubmit={submit}>
        <section className="form vd-box">
        <h2>{editor !== 'new' ? 'Edit dish' : 'Add a dish'}</h2>
        <label>
          Dish name
          <input
            required
            name="name"
            pattern=".*\S.*"
            maxLength={120}
            placeholder="Masala dosa"
            defaultValue={
              copy ? copy.name.slice(0, 112) + ' (copy)' : current?.name
            }
          />
        </label>
        <div className="vd-pair">
          <label>
            Category
            <Choice
              name="category"
              defaultValue={current?.category}
              onChange={(e) => customize(e.target.value === '__custom')}
            >
              {Array.from(new Set([...categories, ...groups])).map((s) => (
                <option key={s}>{s}</option>
              ))}
              <option value="__custom">New category…</option>
            </Choice>
          </label>
          <label>
            Price (₹)
            <input
              name="price"
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              required
              defaultValue={current?.price}
            />
          </label>
        </div>
        {custom && (
          <label>
            New category
            <input name="customCategory" required maxLength={100} />
          </label>
        )}
        <label>
          Description
          <textarea
            name="description"
            maxLength={1200}
            defaultValue={info.description}
            placeholder="Ingredients, portion size and preparation"
          />
        </label>
        <details className="dish-specifics" open={!!Object.keys(info.values).length}><summary>Portion, preparation & ingredients</summary>
        <div className="photo-fields">{specifics.map((name,i)=><label key={name}>{name}<input name={name} defaultValue={info.values[name]} maxLength={i===2?350:100} placeholder={['2 pieces','10 minutes','Potato, coriander, pav','Contains wheat, peanuts','Medium'][i]}/></label>)}</div></details>
        {lengthError&&<p role="alert">Shorten the description and details to 1,200 characters in total.</p>}
        <label>
          Offer (optional)
          <input
            name="offerText"
            maxLength={200}
            defaultValue={current?.offerText || ''}
          />
        </label>
        <label>
          Dish type
          <Choice
            name="isVeg"
            defaultValue={current?.isVeg === false ? 'non_veg' : 'veg'}
          >
            <option value="veg">Veg</option>
            <option value="non_veg">Non-veg</option>
          </Choice>
        </label>
        <label className="tick">
          <input
            type="checkbox"
            name="isAvailable"
            defaultChecked={current?.isAvailable ?? true}
          />
          Available now
        </label>
        </section>
        <DishPhotos assets={data.media||[]} id={editor==='new'?undefined:editor.id} vendor={data.vendor.vendorId} working={uploading} setWorking={setUploading}/>
        <div className="vd-actions editor-actions">
          <button
            type="button"
            disabled={busy||uploading}
            className="outline"
            onClick={() => {
              edit(null);
              duplicate(null);
              customize(false);
            }}
          >
            Cancel
          </button>
          <button className="solid" disabled={busy||uploading}>
            {editor !== 'new' ? 'Save changes' : 'Add dish'}
            <ArrowRight size={17} />
          </button>
        </div>
      </form>
    );
  return (
    <>
      <div className="vd-toolbar">
        <label>
          <Search size={18} />
          <input
            type="search"
            placeholder="Search dishes"
            aria-label="Search dishes"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <Choice
          aria-label="Filter category"
          value={category}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">All categories</option>
          {groups.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Choice>
        <button className="solid" onClick={() => edit('new')}>
          <Plus size={18} />
          Add dish
        </button>
      </div>
      <div className="menu-tools">
        <Choice
          aria-label="Filter dishes"
          value={stock}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="all">All dishes</option>
          <option value="available">In stock</option>
          <option value="sold">Sold out</option>
          <option value="offers">With offers</option>
          <option value="veg">Vegetarian</option>
          <option value="non_veg">Non-veg</option>
        </Choice>
        <Choice
          aria-label="Sort dishes"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="recent">Newest first</option>
          <option value="price">Lowest price</option>
          <option value="popular">Most searched</option>
          <option value="name">Name A–Z</option>
        </Choice>
      </div>
      <section className="vd-box">
        <h2>
          {matches.length} {matches.length === 1 ? 'dish' : 'dishes'}
        </h2>
        {matches.length === 0 && (
          <div className="vd-empty">
            <img src="/food/dosa.webp" alt="" />
            <h3>
              {items.length
                ? 'No matching dishes'
                : 'Start with your best seller'}
            </h3>
            <p>
              {items.length
                ? 'Try another name or category.'
                : 'Add your first dish, price and availability.'}
            </p>
          </div>
        )}
        {matches.map((i) => (
          <div className="vd-dish" key={i.id}>
            {(()=>{const photo=data.media?.find(m=>m.dishId===i.id&&m.visible);return photo?<div className="vd-photo studio-preview"><Visual key={photo.id} item={photo} vendor={data.vendor.vendorId} privateView/></div>:<FoodArtwork type={i.imageUrl} name={i.name} className="vd-photo" />})()}
            <div>
              <b>{i.name}</b>
              <small>
                {i.isVeg ? 'Veg' : 'Non-veg'} · {i.category}
              </small>
              {i.offerText && <small>{i.offerText}</small>}
            </div>
            <strong>₹{i.price}</strong>
            <div className="vd-actions">
              <button
                className="vd-toggle"
                role="switch"
                aria-label={i.name + ' available'}
                aria-checked={i.isAvailable}
                disabled={busy}
                onClick={() =>
                  save(
                    'menu/' + i.id,
                    { isAvailable: !i.isAvailable },
                    i.isAvailable ? 'Marked sold out' : 'Back in stock',
                    'PUT'
                  )
                }
              >
                <i />
                {i.isAvailable ? 'In stock' : 'Sold out'}
              </button>
              <button
                className="round"
                aria-label={'Duplicate ' + i.name}
                onClick={() => {
                  duplicate(i);
                  edit('new');
                  window.scrollTo(0, 0);
                }}
              >
                <Copy size={16} />
              </button>
              <button
                className="round"
                aria-label={'Edit ' + i.name}
                onClick={() => {
                  edit(i);
                  window.scrollTo(0, 0);
                }}
              >
                <Pencil size={16} />
              </button>
              <button
                className="round"
                aria-label={'Remove ' + i.name}
                onClick={() => remove(i)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </section>
      {deleting && (
        <Sheet title="Remove dish?" close={() => remove(null)}>
          <div className="stack">
            <p>Remove {deleting.name} from your menu permanently?</p>
            <button
              className="solid"
              disabled={busy}
              onClick={async () => {
                if (
                  await save(
                    'menu/' + deleting.id,
                    undefined,
                    'Dish removed',
                    'DELETE'
                  )
                )
                  choose('');
                remove(null);
              }}
            >
              Remove dish
            </button>
            <button className="outline" onClick={() => remove(null)}>
              Cancel
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
export function VendorStall({ data, busy, save }: PanelProps) {
  const v = data.vendor;
  const [locating, locate] = useState(false);
  const [pin, setPin] = useState<Point | null>({
    lat: v.latitude,
    lng: v.longitude,
  });
  const [missing, warn] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    const { isPureVeg, ...details } = values(e);
    if (locating) return;
    if (!pin) {
      warn(true);
      return;
    }
    await save(
      'profile',
      {
        ...details,
        phone: v.phone.endsWith(details.phone)
          ? undefined
          : '+91' + details.phone,
        isPureVeg: isPureVeg === 'veg',
        latitude: pin.lat,
        longitude: pin.lng,
      },
      'Stall settings saved',
      'PUT'
    );
  }
  return (
    <form className="vd-columns" onSubmit={submit}>
      <section className="vd-box form">
        <h2>Stall details</h2>
        <label>
          Stall name
          <input
            name="businessName"
            minLength={3}
            maxLength={130}
            required
            defaultValue={v.businessName}
          />
        </label>
        <div className="vd-pair">
          <label>
            Category
            <input
              name="category"
              required
              maxLength={80}
              defaultValue={v.category}
            />
          </label>
          <label>
            Cuisine
            <input
              name="cuisine"
              maxLength={120}
              required
              defaultValue={v.cuisine}
            />
          </label>
        </div>
        <label>
          About your food
          <textarea
            name="description"
            maxLength={400}
            required
            defaultValue={v.description}
          />
        </label>
        <label>
          Mobile (+91)
          <input
            name="phone"
            type="tel"
            pattern="[6-9][0-9]{9}"
            maxLength={10}
            required
            defaultValue={v.phone.slice(-10)}
          />
        </label>
        <div className="duo">
          <label>
            Opens
            <input
              type="time"
              name="openingTime"
              required
              defaultValue={v.openingTime}
            />
          </label>
          <label>
            Closes
            <input
              type="time"
              name="closingTime"
              required
              defaultValue={v.closingTime}
            />
          </label>
        </div>
        <label>
          Food served
          <Choice name="isPureVeg" defaultValue={v.isPureVeg ? 'veg' : 'mixed'}>
            <option value="veg">Pure veg only</option>
            <option value="mixed">Serves non-veg / mixed</option>
          </Choice>
        </label>
      </section>
      <section className="vd-box form">
        <h2>Location</h2>
        <StallAddress
          onPending={locate}
          initialAddress={v.address}
          initialArea={v.locality}
          place={{
            area: v.locality,
            label: v.address,
            lat: v.latitude,
            lng: v.longitude,
          }}
          pin={pin}
          missing={missing}
          update={(p) => {
            setPin(p);
            warn(false);
          }}
        />
        <button disabled={busy || locating} className="solid">
          Save stall settings
        </button>
      </section>
    </form>
  );
}
export function VendorApproval({ data, busy, save }: PanelProps) {
  const v = data.vendor;
  const [type, setType] = useState('fssai_registration');
  return (
    <>
      <section className="vd-box">
        <h2>{data.user.name}</h2>
        <p>
          {v.vendorId} · {v.stallType} · {v.phone}
        </p>
        <div className="vd-row">
          <ShieldCheck />
          <b>Owner identity</b>
          <small>{v.identityVerificationStatus}</small>
        </div>
        <div className="vd-row">
          <ShieldCheck />
          <b>Business documents</b>
          <small>{v.documentVerificationStatus.replaceAll('_', ' ')}</small>
        </div>
        <p>
          {listing(v) === 'Published'
            ? 'Identity and documents approved. Your listing is public.'
            : 'An admin reviews identity and business documents separately. If a document was rejected, check the remarks and submit a correction.'}
        </p>
      </section>
      <div className="vd-columns">
        <section className="vd-box">
          <h2>Document history</h2>
          {data.documents.length === 0 && <p>No documents submitted yet.</p>}
          {[...data.documents]
            .sort((a, b) => b.id - a.id)
            .map((d) => (
              <div key={d.id} className="vd-row">
                <b>
                  {documents[d.documentType as keyof typeof documents] ||
                    d.documentType}
                  <small>
                    {d.documentNumber} · {dateLabel(d.submittedAt)}
                  </small>
                  {d.adminRemarks && <small>{d.adminRemarks}</small>}
                </b>
                <small>{d.status}</small>
              </div>
            ))}
        </section>
        <form
          className="vd-box form"
          onSubmit={async (e) => {
            const form = e.currentTarget;
            const body = values(e);
            if (await save('documents', body, 'Document sent for review')) {
              form.reset();
              setType('fssai_registration');
            }
          }}
        >
          <h2>Submit document</h2>
          <label>
            Document type
            <Choice
              name="documentType"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {Object.entries(documents).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Choice>
          </label>
          <label>
            Document number
            <input
              name="documentNumber"
              key={type}
              required
              maxLength={type === 'fssai_registration' ? 14 : 96}
              pattern={type === 'fssai_registration' ? '[0-9]{14}' : undefined}
              placeholder={
                type === 'fssai_registration'
                  ? '14 digits'
                  : 'Registration number'
              }
            />
          </label>
          <label>
            Document link (optional)
            <input
              name="documentUrl"
              type="url"
              pattern="https://.+"
              maxLength={2048}
              placeholder="https://…"
            />
          </label>
          <button className="solid" disabled={busy}>
            Send for review
          </button>
        </form>
      </div>
      <form
        className="vd-box form"
        onSubmit={(e) => save('profile', values(e), 'Appeal submitted', 'PUT')}
      >
        <h2>Appeals</h2>
        <p>
          Investigation · {v.investigationStatus.replaceAll('_', ' ')} · Appeal
          · {v.appealStatus}
        </p>
        {v.rankingPenaltyReason && <p>{v.rankingPenaltyReason}</p>}
        {v.appealStatus === 'pending' ? (
          <p>{v.appealMessage}</p>
        ) : (
          <>
            <label>
              Request a review
              <textarea
                name="appealMessage"
                required
                maxLength={1500}
                placeholder="Describe the issue and the evidence you want reviewed."
              />
            </label>
            <button className="outline" disabled={busy}>
              Submit appeal
            </button>
          </>
        )}
      </form>
    </>
  );
}
export function VendorFeedback({ data, busy, save }: PanelProps) {
  const [reviews, switchTab] = useState(true);
  const messages = reviews ? data.reviews : data.complaints;
  return (
    <>
      <div className="vd-tabs">
        {['Reviews', 'Reports'].map((name, i) => (
          <button
            key={name}
            aria-pressed={reviews === (i === 0)}
            onClick={() => switchTab(i === 0)}
          >
            {name} · {i ? data.complaints.length : data.reviews.length}
          </button>
        ))}
      </div>
      {!messages.length && (
        <section className="vd-box">
          <h2>{reviews ? 'No reviews yet' : 'No reports'}</h2>
          <p>
            {reviews
              ? 'Verified customer reviews will appear here.'
              : 'Customer reports and your responses will appear here.'}
          </p>
        </section>
      )}
      {messages.map((m) => {
        const review = 'reviewCode' in m;
        const reply = review ? m.vendorReply : m.vendorResponse;
        return (
          <section
            className="vd-box"
            key={(review ? 'review' : 'report') + m.id}
          >
            <h2>{review ? m.overallRating + ' / 5' : m.title}</h2>
            <small>
              {review
                ? m.reviewCode
                : m.complaintCode +
                  ' · ' +
                  m.category +
                  ' · ' +
                  m.status.replaceAll('_', ' ') +
                  ' · ' +
                  m.aiSeverity}
            </small>
            <p>{review ? m.reviewText : m.description}</p>
            {!review && m.aiPatternAnalysis && <p>{m.aiPatternAnalysis}</p>}
            {reply ? (
              <p>
                <b>Your reply</b> · {reply}
              </p>
            ) : review ||
              ['submitted', 'under_investigation'].includes(m.status) ? (
              <form
                className="form"
                onSubmit={(e) =>
                  save(
                    review
                      ? 'reviews/' + m.id + '/reply'
                      : 'complaints/' + m.id + '/respond',
                    values(e),
                    'Reply posted'
                  )
                }
              >
                <label>
                  Your response
                  <textarea
                    name={review ? 'replyText' : 'responseText'}
                    maxLength={2000}
                    required
                  />
                </label>
                <button className="solid" disabled={busy}>
                  Post reply
                </button>
              </form>
            ) : (
              <p>Report closed</p>
            )}
          </section>
        );
      })}
    </>
  );
}
