import {useState,type ChangeEvent} from 'react';
import {ImagePlus,ChevronLeft,ChevronRight,Star,Trash2,Check,Images} from 'lucide-react';
import {authorizedFetch} from '../lib/api';
import {dishLimit,mediaLimit,type Asset} from '../media';
import {Visual} from './StallMedia';
import {Choice} from './Choice';
import './studio.css';

export async function optimisePhoto(file:File){
 if(!file.type.startsWith('image/')||!window.createImageBitmap)return file;
 const bitmap=await createImageBitmap(file);
 try{
 const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
 if(scale===1&&file.size<400000)return file;
 const c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
 c.getContext('2d')!.drawImage(bitmap,0,0,c.width,c.height);
 const blob=await new Promise<Blob|null>(done=>c.toBlob(done,'image/webp',.87));
 return blob&&blob.size<file.size?new File([blob],'photo.webp',{type:blob.type}):file;
 }finally{bitmap.close()}
}
export function PhotoStyle({item,patch}:{item:Asset;patch:(change:Partial<Asset>)=>void}){
 return <>
 <div className="vd-pair">
 <label>Shape<Choice value={item.shape} onChange={e=>patch({shape:e.target.value as Asset['shape']})}>
 <option value="rounded">Rounded</option><option value="square">Square</option><option value="wide">Wide</option><option value="circle">Circle</option></Choice></label>
 <label>Animation<Choice value={item.motion} onChange={e=>patch({motion:e.target.value as Asset['motion']})}>
 <option value="none">Off</option><option value="zoom">Slow zoom</option><option value="float">Float</option></Choice></label>
 </div>
 <div className="photo-themes" aria-label="Photo theme" role="group">{(['plain','mango','mint','rose','night'] as const).map(t=><button type="button" key={t} aria-pressed={(item.theme||'plain')===t} onClick={()=>patch({theme:t})}><span data-frame={t}>{(item.theme||'plain')===t&&<Check size={15}/>}</span>{t}</button>)}</div>
 <div className="vd-pair"><label>Focus · {item.focus}%<input type="range" min="0" max="100" value={item.focus} onChange={e=>patch({focus:Number(e.target.value)})}/></label>
 {!item.type.startsWith('video')&&<label>Zoom · {item.zoom}×<input type="range" min="1" max="2" step=".05" value={item.zoom} onChange={e=>patch({zoom:Number(e.target.value)})}/></label>}</div>
 <label>Caption<input placeholder="Describe this photo" maxLength={120} value={item.caption} onChange={e=>patch({caption:e.target.value})}/></label>
 </>
}
export function DishPhotos({assets,vendor,id,working,setWorking}:{assets:Asset[];vendor:string;id?:number;working:boolean;setWorking:(x:boolean)=>void}){
 const [photos,set]=useState(()=>assets.filter(i=>i.dishId===id&&i.visible&&i.placement==='dish'));
 const [at,select]=useState(0),[error,fail]=useState(''),[progress,say]=useState('');
 const [uploads,keep]=useState<Asset[]>([]);
 const item=photos[at];
 const drafts=Array.from(new Map([...uploads,...assets].filter(i=>!i.visible&&!i.dishId&&i.type.startsWith('image/')&&!photos.some(p=>p.id===i.id)).map(i=>[i.id,i])).values());
 function reorder(index:number){
 const next=photos.slice();next.splice(at,1);next.splice(index,0,item);set(next);select(index);
 }
 async function upload(e:ChangeEvent<HTMLInputElement>){
 const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';
 fail('');if(!files.length)return;
 if(files.length+photos.length>dishLimit)return fail('Choose up to six photos per dish.');
 if(files.some(file=>!file.size||file.size>mediaLimit||!['image/jpeg','image/png','image/webp'].includes(file.type)))return fail('Use JPG, WebP or PNG photos up to 16 MB each.');
 setWorking(true);
 try{
 for(const [index,file] of files.entries()){
 say('Uploading '+(index+1)+' of '+files.length+'…');
 const r=await authorizedFetch('/api/vendor/media',{method:'POST',body:await optimisePhoto(file),headers:{'Content-Type':'application/octet-stream'},signal:AbortSignal.timeout(90000)});
 const result=await r.json().catch(()=>null);
 if(!r.ok||!result?.item)throw Error(result?.error||'Upload failed. Please try again.');
 const next:Asset=result.item;
 keep(prev=>[next,...prev]);set(prev=>[...prev,next]);select(photos.length+index);
 }
 }catch(e){fail((e as Error).message)}finally{setWorking(false);say('')}
 }
 return <section className="vd-box form dish-photos">
 <div className="gallery-heading"><h2>Dish photos</h2><b>{photos.length} / {dishLimit}</b></div>
 <input type="hidden" name="gallery" value={JSON.stringify(photos.map(({id,shape,motion,theme,focus,zoom,caption})=>({id,shape,motion,theme,focus,zoom,caption})))}/>
 <fieldset disabled={working} className="photo-fields">
 {item&&<><div className="studio-preview" data-frame={item.theme||"plain"}><Visual key={item.id} item={item} vendor={vendor} privateView/></div>
 <div className="photo-strip">{photos.map((i,n)=><button type="button" key={i.id} aria-label={'Photo '+(n+1)} aria-pressed={at===n} onClick={()=>select(n)}><Visual item={i} vendor={vendor} privateView/>{!n&&<Star size={14} fill="currentColor"/>}</button>)}</div>
 <div className="photo-controls">
 <button type="button" disabled={!at} onClick={()=>reorder(0)}><Star size={16}/>{at?'Make cover':'Cover'}</button>
 <button type="button" aria-label="Move photo left" disabled={!at} onClick={()=>reorder(at-1)}><ChevronLeft size={18}/></button>
 <button type="button" aria-label="Move photo right" disabled={at===photos.length-1} onClick={()=>reorder(at+1)}><ChevronRight size={18}/></button>
 <button type="button" aria-label="Remove from dish" onClick={()=>{set(photos.filter(p=>p!==item));select(Math.max(0,at-1))}}><Trash2 size={17}/></button>
 </div>
 <PhotoStyle item={item} patch={change=>set(photos.map(p=>p===item?{...p,...change}:p))}/>
 </>}
 {photos.length<dishLimit&&<label className={'photo-upload '+(!item?'empty':'')}><ImagePlus size={item?21:32}/><b>{progress|| (item?'Add more photos':'Upload dish photos')}</b><small>JPG, PNG or WebP · 16 MB each</small><input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="Upload dish photos" onChange={upload}/></label>}
 {drafts.length>0&&photos.length<dishLimit&&<details><summary><Images size={17}/> Use private photos ({drafts.length})</summary><div className="photo-strip">{drafts.map(i=><button type="button" key={i.id} aria-label={'Add '+(i.caption||'private photo')} onClick={()=>{set([...photos,i]);select(photos.length)}}><Visual item={i} vendor={vendor} privateView/></button>)}</div></details>}
 </fieldset>
 <small>First photo is the cover. Saving publishes selected photos with the dish. Unused uploads stay private in Marketing.</small>
 {error&&<p role="alert">{error}</p>}
 </section>
}
