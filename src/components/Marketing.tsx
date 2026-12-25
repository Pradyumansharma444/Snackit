import { useState, type ChangeEvent } from 'react';
import {PhotoStyle,optimisePhoto} from './DishPhotos';
import {galleryLimit} from '../media';
import { ImagePlus, Trash2, ArrowUp, Check,Clapperboard,Images,PanelsTopLeft,MessageSquare } from 'lucide-react';
import { mediaLimit, type Asset } from '../media';
import { Choice } from './Choice';
import { Visual } from './StallMedia';
import { Sheet } from './Shell';
import type { PanelProps } from './vendorModel';
export function Marketing(props: PanelProps) {
  const { data, busy, save } = props;
  const items = data.media || [];
 const modes=[['header','Stall banner','Top of your stall page',PanelsTopLeft],['bio','Photo gallery','Under your introduction',Images],['reviews','Review gallery','Before customer reviews',MessageSquare],['reel','Video reels','After customer reviews',Clapperboard]] as const;
 const [destination,dest]=useState<string>('header');
  const [selected, choose] = useState('');
  const [error, fail] = useState('');
  const active = items.find((i) => i.id === selected) || items[0];
  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    fail('');
    if (file.size > mediaLimit || !file.size)
      return fail('Choose a non-empty file up to 16 MB.');
    try{if (
      await save(
        'media?placement='+destination,
        await optimisePhoto(file),
        'Uploaded privately. Choose a placement and publish.'
      )
    )
      choose('');}catch{fail('Unable to read this file. Try a different photo.');}
  }
  return (
    <>
      <div className="campaigns">{modes.map(([id,label,detail,Icon])=><button key={id} disabled={busy} aria-pressed={id===destination} onClick={()=>dest(id)}><Icon size={23}/><strong>{label}</strong><small>{detail}</small></button>)}</div>
      <section className="vd-box media-intro">
        <div>
          <h2>{modes.find(m=>m[0]===destination)?.[1]} · {items.length}/{galleryLimit} used</h2>
          <p>
            {destination==="reel"?"Use a vertical video for the best fit.":"Upload a photo or a short video."} New uploads stay private until you
            publish. Customers see published media once your stall is approved.
          </p>
          <small>JPEG, PNG, WebP, MP4 or WebM · 16 MB each</small>
        </div>
        <label className="solid">
          <ImagePlus size={19} />
          {busy ? 'Please wait…' : 'Upload media'}
          <input
            type="file"
            aria-label="Upload media"
            accept={destination==='reel'?'video/mp4,video/webm':'image/jpeg,image/png,image/webp,video/mp4,video/webm'}
            disabled={busy || items.length >= galleryLimit}
            onChange={upload}
          />
        </label>
      </section>
      {error && <p role="alert">{error}</p>}
      {active ? (
        <>
          <div className="media-list">
            {items.map((i, n) => (
              <button
                key={i.id}
                aria-pressed={active.id === i.id}
                onClick={() => choose(i.id)}
              >
                {n + 1}. {i.caption || i.type.split('/')[0]} ·{' '}
                {i.placement} · {i.visible ? 'Published' : 'Draft'}
              </button>
            ))}
          </div>
          <Editor key={active.id} item={active} {...props} />
        </>
      ) : (
        <div className="vd-empty campaign-empty">
          <img src="/food/chaat.webp" alt="" />
          <h3>{modes.find(m=>m[0]===destination)?.[2]}</h3>
          <p>
            {destination==='reel'?'Show a short kitchen clip in a vertical, swipeable row. Videos can loop on mute.':destination==='header'?'Try a wide photo of your counter or signature dish. Customers can browse multiple banners.':'Choose a food photo, add a caption and pick a theme before publishing.'}
          </p>
        </div>
      )}
    </>
  );
}
function Editor({ item, data, busy, save }: PanelProps & { item: Asset }) {
  const [draft, set] = useState(item),
    [remove, confirm] = useState(false);
  const video = draft.type.startsWith('video');
  const patch = (change: Partial<Asset>) => set({ ...draft, ...change });
  async function store(visible: boolean, first = false) {
    const { id, type, ...body } = draft;
    if (
      await save(
        'media/' + id,
        { ...body, visible, first },
        visible ? 'Placement saved' : 'Saved privately',
        'PUT'
      )
    )
      patch({ visible });
  }
  return (
    <div className="vd-columns">
      <section className="vd-box">
        <h2>Live preview</h2>
        <p>
          {item.visible ? 'Published placement' : 'Private draft'} ·{' '}
          {video ? 'Video' : 'Photo'}
        </p>
        <div data-frame={draft.theme||'plain'} className={'studio-preview '+(draft.placement==='reel'?'portrait-preview':'')}>
          <Visual item={draft} vendor={data.vendor.vendorId} privateView />
        </div>
        <p>{draft.caption}</p>
        <div className="vd-actions">
          <button
            className="outline"
            disabled={busy}
            onClick={() => store(draft.visible, true)}
          >
            <ArrowUp size={16} />
            Move to first
          </button>
          <button
            className="round"
            aria-label="Delete media"
            onClick={() => confirm(true)}
          >
            <Trash2 size={18} />
          </button>
        </div>
      </section>
      <section className="vd-box form">
        <h2>Display settings</h2>
        <label>
          Show in
          <Choice
            value={draft.placement}
            onChange={(e) =>
              patch({
                placement: e.target.value as Asset['placement'],
                dishId: null,
                ...(e.target.value==='reel'?{shape:'rounded',motion:'none',autoplay:true}:{}),
              })
            }
          >
            <option value="header">Stall header</option>
            <option value="bio">Below bio</option>
            <option value="reviews">Above reviews</option>
            {video&&<option value="reel">Reels below reviews</option>}
            {!video && <option value="dish">Menu dish photo</option>}
          </Choice>
        </label>
        {draft.placement === 'dish' && (
          <label>
            Menu item
            <Choice
              value={draft.dishId || ''}
              onChange={(e) =>
                patch({ dishId: Number(e.target.value) || null })
              }
            >
              <option value="">Select a dish</option>
              {data.menuItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Choice>
            <small>
              Add the dish in Menu first. Use Menu to order photos.
            </small>
          </label>
        )}
        {draft.placement==='reel'?<label>Reel caption<input value={draft.caption} maxLength={120} onChange={e=>patch({caption:e.target.value})}/></label>:<PhotoStyle item={draft} patch={patch}/>}
        {video&&<label className="tick"><input type="checkbox" checked={draft.autoplay} onChange={e=>patch({autoplay:e.target.checked})}/>Autoplay muted and loop when visible</label>}
        <div className="vd-actions">
          <button
            disabled={busy}
            className="outline"
            onClick={() => store(false)}
          >
            {item.visible ? 'Unpublish' : 'Save draft'}
          </button>
          <button
            className="solid"
            disabled={busy || (draft.placement === 'dish' && !draft.dishId)}
            onClick={() => store(true)}
          >
            <Check size={17} />
            {item.visible ? 'Save placement' : 'Publish'}
          </button>
        </div>
      </section>
      {remove && (
        <Sheet title="Delete this upload?" close={() => confirm(false)}>
          <p>It will be removed from your gallery and customer pages.</p>
          <div className="vd-actions">
            <button className="outline" onClick={() => confirm(false)}>
              Cancel
            </button>
            <button
              className="solid"
              disabled={busy}
              onClick={async () => {
                await save(
                  'media/' + item.id,
                  undefined,
                  'Upload removed',
                  'DELETE'
                );
                confirm(false);
              }}
            >
              Delete permanently
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
