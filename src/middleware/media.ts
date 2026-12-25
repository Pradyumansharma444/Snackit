import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomUUID, createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { fileTypeFromBuffer } from 'file-type';
import {dishLimit,galleryLimit} from '../media.ts';
import {photoStyle,type dishGallery} from './inputs.ts';
import { z } from 'zod';
import {
  requireAuth,
  requireRole,
  optionalAuth,
  type AuthRequest,
} from './auth.ts';
import { apiFailure } from './http.ts';
import { createPool } from '../db/index.ts';
import { mediaLimit, type Asset } from '../media.ts';

// Single-host storage outside the Vite root. Only server-generated file names.
function folder(vendor: string) {
  const root =
    process.env.SNACKIT_MEDIA_DIR ||
    join(
      homedir(),
      '.snackit',
      'media',
      process.env.FIREBASE_PROJECT_ID || 'local'
    );
  return resolve(root, createHash('sha256').update(vendor).digest('hex'));
}
export function mediaFor(id: string): Asset[] {
  const file = join(folder(id), 'gallery.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}
function commit(id: string, assets: Asset[]) {
  const file = join(folder(id), 'gallery.json');
  writeFileSync(file + '.tmp', JSON.stringify(assets), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}
type Gallery=z.infer<typeof dishGallery>;
function validateGallery(list:Asset[],dish:number|null,photos:Gallery){
 return photos.every(p=>list.some(i=>i.id===p.id&&i.type.startsWith('image/')&&
 ((dish!==null&&i.dishId===dish)||(!i.visible&&i.dishId===null))));
}
export function canAttach(vendor:string,dish:number|null,photos:Gallery){
 return validateGallery(mediaFor(vendor),dish,photos);
}
// A removed photo returns to private drafts, so it can be reused or deleted.
export function attachGallery(vendor:string,dish:number,photos:Gallery){
 const list=mediaFor(vendor);
 if(!validateGallery(list,dish,photos))throw Error('Gallery changed during save');
 if(!photos.length&&!list.some(i=>i.dishId===dish))return;
 const selected=photos.map(p=>({...list.find(i=>i.id===p.id)!,...p,placement:'dish' as const,dishId:dish,visible:true,autoplay:false}));
 const rest=list.filter(i=>!photos.some(p=>p.id===i.id)).map(i=>i.dishId===dish?{...i,dishId:null,placement:'bio' as const,visible:false}:i);
 commit(vendor,[...selected,...rest]);
}
const settings=photoStyle.extend({
  placement:z.enum(['header','bio','reviews','dish','reel']),
  autoplay:z.boolean(),visible:z.boolean(),
  dishId: z.number().int().positive().nullable(),
  first: z.boolean().optional(),
});
async function owner(req: AuthRequest) {
  const { rows } = await createPool().query(
    'SELECT vendor_id FROM vendors WHERE owner_user_id=$1',
    [req.authUser!.id]
  );
  return rows[0]?.vendor_id as string | undefined;
}
export function installMedia(app: Express) {
  const gate = [requireAuth, requireRole(['vendor'])];
  app.post(
    '/api/vendor/media',
    ...gate,
    rateLimit({ windowMs: 60000, limit: 15 }),
    express.raw({
      type: 'application/octet-stream',
      limit: mediaLimit,
      inflate: false,
    }),
    async (req: AuthRequest, res) => {
      try {
        const vendor = await owner(req);
        if (!vendor) return res.sendStatus(403);
        if (!Buffer.isBuffer(req.body) || !req.body.length)
          return res.status(400).json({ error: 'Choose a photo or video.' });
        const kind = await fileTypeFromBuffer(req.body).catch(() => undefined);
        if (
          !kind ||
          ![
            'image/jpeg',
            'image/webp',
            'image/png',
            'video/mp4',
            'video/webm',
          ].includes(kind.mime)
        )
          return res
            .status(415)
            .json({ error: 'Upload a JPEG, WebP, PNG, MP4 or WebM.' });
        const assets = mediaFor(vendor);
        if (assets.length >= galleryLimit)
          return res
            .status(409)
            .json({ error: 'Remove an item before adding more. Limit is 36.' });
        const destination=z.enum(['header','bio','reviews','reel']).safeParse(req.query.placement||'header');
        if(!destination.success||(destination.data==='reel'&&!kind.mime.startsWith('video/')))return res.status(400).json({error:'Select a valid destination and media type.'});
        const item: Asset = {
          id: randomUUID(),
          type: kind.mime,
          placement:destination.data,
          visible: false,
          caption: '',
          shape:destination.data==='header'&&req.query.placement?'wide':'rounded',
          motion: 'none',
          autoplay: destination.data==="reel",
          zoom: 1,
          focus: 50,
          dishId: null,
        };
        mkdirSync(folder(vendor), { recursive: true, mode: 0o700 });
        const file = join(folder(vendor), item.id);
        writeFileSync(file, req.body, { flag: 'wx', mode: 0o600 });
        try {
          commit(vendor, [item, ...assets]);
        } catch (err) {
          rmSync(file, { force: true });
          throw err;
        }
        res.json({ item });
      } catch (e) {
        apiFailure(req, res, e);
      }
    }
  );
  app.put('/api/vendor/media/:id', ...gate, async (req: AuthRequest, res) => {
    try {
      const vendor = await owner(req);
      if (!vendor) return res.sendStatus(403);
      const parsed = settings.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: 'Check the display settings.' });
      const { first, ...settingsData } = parsed.data;
      if (settingsData.placement === 'dish') {
        const match = await createPool().query(
          'SELECT id FROM menu_items WHERE vendor_id=$1 AND id=$2',
          [vendor, settingsData.dishId]
        );
        if (!match.rowCount)
          return res
            .status(400)
            .json({ error: 'Select a dish from this stall.' });
      } else settingsData.dishId = null;
      const list = mediaFor(vendor),
        item = list.find((i) => i.id === req.params.id);
      if (!item) return res.sendStatus(404);
      if (settingsData.placement === 'dish' && item.type.startsWith('video'))
        return res.status(400).json({ error: 'Use a photo for a dish.' });
      if(settingsData.placement==='reel'&&!item.type.startsWith('video/'))return res.status(400).json({error:'Choose a video for a reel.'});
      if(settingsData.placement==='dish'&&settingsData.visible&&list.filter(i=>i.id!==item.id&&i.visible&&i.dishId===settingsData.dishId).length>=dishLimit)return res.status(409).json({error:'A dish can have up to six photos.'});
      Object.assign(item, settingsData);
      commit(vendor, first ? [item, ...list.filter((i) => i !== item)] : list);
      res.json({ item });
    } catch (e) {
      apiFailure(req, res, e);
    }
  });
  app.delete(
    '/api/vendor/media/:id',
    ...gate,
    async (req: AuthRequest, res) => {
      try {
        const vendor = await owner(req);
        if (!vendor) return res.sendStatus(403);
        const list = mediaFor(vendor),
          item = list.find((i) => i.id === req.params.id);
        if (!item) return res.sendStatus(404);
        commit(
          vendor,
          list.filter((i) => i !== item)
        );
        rmSync(join(folder(vendor), item.id), { force: true });
        res.json({ ok: true });
      } catch (e) {
        apiFailure(req, res, e);
      }
    }
  );
  app.get(
    '/api/stall-media/:vendor/:id',
    optionalAuth,
    async (req: AuthRequest, res) => {
      try {
        const vendor = String(req.params.vendor);
        const item = mediaFor(vendor).find((i) => i.id === req.params.id);
        if (!item) return res.sendStatus(404);
        const { rows } = await createPool().query(
          "SELECT v.owner_user_id, v.identity_verification_status='verified' AND v.document_verification_status='verified' AS published FROM vendors v JOIN users u ON u.id=v.owner_user_id WHERE v.vendor_id=$1 AND u.role='vendor' AND u.account_status<>'suspended'",
          [vendor]
        );
        if (
          !rows[0] ||
          (!(item.visible && rows[0].published) &&
            req.authUser?.id !== rows[0].owner_user_id)
        )
          return res.sendStatus(404);
        res
          .type(item.type)
          .sendFile(join(folder(vendor), item.id), {
            cacheControl: false,
            dotfiles: 'allow',
          });
      } catch (e) {
        apiFailure(req, res, e);
      }
    }
  );
}
