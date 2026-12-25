import { useState, useEffect, useRef } from 'react';
import { Download, Printer, ImagePlus, Check, RotateCcw } from 'lucide-react';
import { listing, type PanelProps } from './vendorModel';
import { Choice } from './Choice';
const themes = [
  ['Mango', '#ffd970', '#ff8341'],
  ['Cherry', '#ffbbbe', '#f15966'],
  ['Mint', '#acf6d7', '#32b595'],
  ['Sky', '#c2eaff', '#6798f7'],
  ['Lilac', '#e6d4ff', '#9973fa'],
  ['Peach', '#ffdfb9', '#ff8d96'],
  ['Lime', '#eeffa0', '#9ad359'],
  ['Chai', '#ffdfaf', '#b47b50'],
  ['Berry', '#ffb5de', '#bf66ab'],
  ['Ocean', '#8df7ed', '#388fc6'],
  ['Sunrise', '#ffe890', '#ef719d'],
  ['Slate', '#e2e9f4', '#89a3c3'],
  ['Velvet', '#6431d3', '#35147f'],
  ['Hibiscus', '#a72a56', '#56152f'],
  ['Lagoon', '#02635f', '#002a45'],
];
const defaults = {
  theme: 12,
  x: 50,
  y: 50,
  size: 644,
  focusY: 50,
  ink: '#131729',
  end: '#482979',
  mix: false,
  style: 'Liquid',
  background: '',
  focus: 50,
  zoom: 1,
};
function image(source: string) {
  const img = new Image();
  img.src = source;
  return img.decode().then(() => img);
}
function readable(hex: string) {
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((s) => parseInt(s, 16));
  const factor = Math.min(
    1,
    98 / Math.max(1, rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114)
  );
  return 'rgb(' + rgb.map((v) => Math.round(v * factor)).join(',') + ')';
}
async function decode(source: string) {
  const [{ default: scan }, { default: QR }, img] = await Promise.all([
    import('jsqr'),
    import('qrcode'),
    image(source),
  ]);
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const payload = scan(
    ctx.getImageData(0, 0, c.width, c.height).data,
    c.width,
    c.height
  )?.data;
  if (!payload) throw Error('Unreadable code');
  return {
    payload,
    modules: QR.create(payload, { errorCorrectionLevel: 'H' }).modules,
    scan,
  };
}
type Matrix = Awaited<ReturnType<typeof decode>>;
type Layout = typeof defaults;
const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
function position(s: Layout, size: number) {
  return {
    left: Math.round(48 + ((984 - size) * s.x) / 100),
    top: Math.round(288 + ((808 - size) * s.y) / 100),
  };
}
function compose(
  canvas: HTMLCanvasElement,
  layers: { paper: HTMLCanvasElement; stamp: HTMLCanvasElement },
  s: Layout
) {
  const ctx = canvas.getContext('2d')!;
  const { left, top } = position(s, layers.stamp.width);
  ctx.drawImage(layers.paper, 0, 0);
  ctx.drawImage(layers.stamp, left, top);
}
async function paint(
  matrix: Matrix,
  settings: Layout,
  name: string,
  id: string,
  code: string
) {
  const { modules, scan, payload } = matrix;
  if (!/^[0-9]{4}$/.test(code)) throw Error('Missing code');
  const paper = document.createElement('canvas');
  paper.width = 1080;
  paper.height = 1440;
  const ctx = paper.getContext('2d')!;
  const [, a, b] = themes[settings.theme];
  const dark = !!settings.background || settings.theme >= 12;
  const gradient = ctx.createLinearGradient(0, 0, 950, 1440);
  gradient.addColorStop(0, a);
  gradient.addColorStop(1, b);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, 1440);
  if (settings.background) {
    const pic = await image(settings.background);
    const factor =
      Math.max(1080 / pic.width, 1440 / pic.height) * settings.zoom;
    const w = pic.width * factor,
      h = pic.height * factor;
    ctx.drawImage(
      pic,
      ((1080 - w) * settings.focus) / 100,
      ((1440 - h) * settings.focusY) / 100,
      w,
      h
    );
    const shade = ctx.createLinearGradient(0, 0, 0, 1440);
    for (const [at, alpha] of [
      [0, 0.85],
      [0.17, 0.72],
      [0.33, 0.05],
      [0.66, 0.04],
      [0.8, 0.72],
      [1, 0.88],
    ])
      shade.addColorStop(at, 'rgba(13,10,21,' + alpha + ')');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1080, 1440);
  } else {
    ctx.save();
    const kind = settings.theme % 4;
    const accent = dark ? '#ffffff22' : '#ffffff66';
    const deep = dark ? '#10073155' : '#47112d19';
    function disc(x: number, y: number, r: number, c: string) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
    }
    if (kind === 0) {
      for (const x of [0, 1080])
        for (const y of [0, 1440]) {
          disc(x, y, 265, deep);
          disc(x, y, 240, b);
          disc(x, y, 221, deep);
        }
      for (let i = 0; i < 22; i++)
        disc(
          (i * 431) % 1080,
          310 + ((i * 181) % 775),
          8 + (i % 4) * 10,
          i % 2 ? deep : accent
        );
    } else if (kind === 1) {
      ctx.translate(540, 705);
      for (let i = 9; i >= 0; i--) {
        ctx.rotate(0.145);
        const radius = 305 + i * 22;
        ctx.fillStyle = i % 2 ? deep : accent;
        ctx.beginPath();
        ctx.roundRect(-radius, -radius, radius * 2, radius * 2, 65);
        ctx.fill();
      }
    } else if (kind === 2) {
      for (let i = 0; i < 2; i++) {
        ctx.save();
        if (i) {
          ctx.translate(1080, 1440);
          ctx.rotate(Math.PI);
        }
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          ctx.moveTo(-40, 1410 - j * 26);
          ctx.bezierCurveTo(
            240,
            1090 - j * 26,
            580,
            1370 - j * 26,
            1140,
            590 - j * 26
          );
          ctx.lineWidth = j === 0 ? 28 : 8;
          ctx.strokeStyle = j % 2 ? deep : accent;
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      ctx.translate(540, 700);
      for (let i = 0; i < 32; i++) {
        ctx.rotate(Math.PI / 16);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(1080, -48);
        ctx.lineTo(1080, 48);
        ctx.fillStyle = '#ffffff26';
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.textAlign = 'center';
  const colour = dark ? '#ffffff' : '#201428';
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(404, 50, 272, 80, 40);
  ctx.fill();
  ctx.fillStyle = dark ? '#301850' : '#ffffff';
  ctx.font = '900 54px "DM Sans Variable", sans-serif';
  ctx.fillText('snackit', 540, 108);
  ctx.fillStyle = colour;
  ctx.font = '900 68px "DM Sans Variable", sans-serif';
  const words = name.split(/\s+/);
  let cut = words.length;
  if (ctx.measureText(name).width > 950 && words.length > 1) {
    cut = 1;
    for (let i = 2; i < words.length; i++)
      if (
        Math.abs(words.slice(0, i).join(' ').length - name.length / 2) <
        Math.abs(words.slice(0, cut).join(' ').length - name.length / 2)
      )
        cut = i;
    ctx.font = '800 52px "DM Sans Variable", sans-serif';
    ctx.fillText(words.slice(cut).join(' '), 540, 261, 960);
  }
  ctx.fillText(
    words.slice(0, cut).join(' '),
    540,
    cut === words.length ? 234 : 202,
    960
  );
  ctx.font = '900 66px "DM Sans Variable", sans-serif';
  ctx.fillText('Scan to check in', 540, 1185);
  ctx.font = '600 35px "DM Sans Variable", sans-serif';
  ctx.fillText('Or enter this stall code in Snackit', 540, 1245);
  for (let i = 0; i < 4; i++) {
    const x = 372 + i * 112;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.roundRect(x - 49, 1275, 98, 96, 22);
    ctx.fill();
    ctx.fillStyle = dark ? '#201428' : '#fff';
    ctx.font = '900 68px "DM Sans Variable",sans-serif';
    ctx.fillText(code[i], x, 1346);
  }
  ctx.fillStyle = colour;
  ctx.font = '700 23px "DM Sans Variable",sans-serif';
  ctx.fillText(id, 540, 1410);
  const stamp = document.createElement('canvas');
  const n = modules.size,
    cell = Math.floor((settings.size - 16) / (n + 8)),
    size = cell * (n + 8) + 16;
  stamp.width = stamp.height = size;
  const g = stamp.getContext('2d')!;
  const ink = g.createLinearGradient(0, 0, size, size);
  ink.addColorStop(0, readable(settings.ink));
  ink.addColorStop(1, readable(settings.mix ? settings.end : settings.ink));
  function tile(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number | number[],
    colour: string | CanvasGradient = ink
  ) {
    g.fillStyle = colour;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }
  tile(0, 0, size, size, cell * 3, ink);
  tile(5, 5, size - 10, size - 10, cell * 3 - 5, 'white');
  const style = settings.style,
    modern = ['Liquid', 'Petal', 'Pill', 'Mosaic'].includes(style);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!modules.get(y, x)) continue;
      const xx = 8 + (x + 4) * cell,
        yy = 8 + (y + 4) * cell;
      const finder =
        (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
      if (finder) {
        if ((x !== 0 && x !== n - 7) || (y !== 0 && y !== n - 7)) continue;
        for (const j of [0, 1, 2]) {
          const r = modern ? cell * (1.8 - j * 0.48) : 0;
          tile(
            xx + j * cell,
            yy + j * cell,
            (7 - j * 2) * cell,
            (7 - j * 2) * cell,
            style === 'Petal' ? [r, 0, r, 0] : r,
            j === 1 ? 'white' : ink
          );
        }
        continue;
      }
      const above = y > 0 && modules.get(y - 1, x),
        below = y < n - 1 && modules.get(y + 1, x),
        left = x > 0 && modules.get(y, x - 1),
        right = x < n - 1 && modules.get(y, x + 1);
      const r = cell * 0.5;
      if (style === 'Liquid')
        tile(xx, yy, cell, cell, [
          above || left ? 0 : r,
          above || right ? 0 : r,
          below || right ? 0 : r,
          below || left ? 0 : r,
        ]);
      else if (style === 'Petal')
        tile(xx, yy, cell, cell, (x + y) % 2 ? [r, 0, r, 0] : [0, r, 0, r]);
      else if (style === 'Pill')
        tile(xx, yy, cell, cell, [
          above ? 0 : r,
          above ? 0 : r,
          below ? 0 : r,
          below ? 0 : r,
        ]);
      else if (style === 'Mosaic')
        tile(xx + 0.4, yy + 0.4, cell - 0.8, cell - 0.8, cell * 0.17);
      else
        tile(
          xx,
          yy,
          cell,
          cell,
          style === 'Classic'
            ? 0
            : style === 'Dots'
              ? cell * 0.405
              : cell * 0.27
        );
    }
  if (scan(g.getImageData(0, 0, size, size).data, size, size)?.data !== payload)
    throw Error('Scan failed');
  return { paper, stamp };
}
export function VendorQR({ data }: PanelProps) {
  const v = data.vendor,
    key = 'snackit.qr.' + v.vendorId;
  const [settings, set] = useState<typeof defaults>(() => {
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem(key) || '{}') };
    } catch {
      return defaults;
    }
  });
  const [poster, show] = useState(''),
    [error, fail] = useState(''),
    [ready, mark] = useState(false),
    [message, say] = useState('');
  const preview = useRef<HTMLCanvasElement>(null);
  const layers = useRef<Awaited<ReturnType<typeof paint>> | null>(null);
  const drag = useRef<{ dx: number; dy: number; x: number; y: number } | null>(
    null
  );
  const matrix = useRef<Promise<Matrix> | null>(null);
  function patch(values: Partial<typeof defaults>) {
    mark(false);
    say('');
    set((prev) => ({ ...prev, ...values }));
  }
  useEffect(() => {
    matrix.current = decode(data.qrDataUrl);
    matrix.current.catch(() => {});
  }, [data.qrDataUrl]);
  useEffect(() => {
    let active = true;
    mark(false);
    fail('');
    const timer = setTimeout(async () => {
      try {
        const png = await paint(
          await matrix.current!,
          settings,
          v.businessName,
          v.vendorId,
          data.manualCode
        );
        if (active) {
          const canvas = preview.current!;
          layers.current = png;
          compose(canvas, png, settings);
          show(canvas.toDataURL());
          mark(true);
        }
      } catch {
        if (active)
          fail(
            'Scan check failed. Reset the design or download the original QR.'
          );
      }
    }, 155);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [settings, data.qrDataUrl, v.businessName, v.vendorId, data.manualCode]);
  async function background(file: File) {
    try {
      if (
        file.size > 12 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      )
        throw Error();
      const pic = await createImageBitmap(file);
      const c = document.createElement('canvas');
      const scale = Math.min(1, 1600 / Math.max(pic.width, pic.height));
      c.width = pic.width * scale;
      c.height = pic.height * scale;
      c.getContext('2d')!.drawImage(pic, 0, 0, c.width, c.height);
      pic.close();
      patch({
        background: c.toDataURL('image/jpeg', 0.86),
        focus: 50,
        focusY: 50,
        zoom: 1,
      });
    } catch {
      say('Choose a JPEG, PNG or WebP under 12 MB.');
    }
  }
  return (
    <div className="vd-columns qr-work">
      <section className="vd-box vd-stand qr-print">
        <canvas
          ref={preview}
          className="qr-poster"
          width={1080}
          height={1440}
          aria-label={'QR stand for ' + v.businessName}
          onPointerDown={(e) => {
            if (!ready || !layers.current || !e.isPrimary) return;
            const size = layers.current.stamp.width;
            const rect = e.currentTarget.getBoundingClientRect();
            const { left, top } = position(settings, size);
            const dx = ((e.clientX - rect.left) * 1080) / rect.width - left,
              dy = ((e.clientY - rect.top) * 1440) / rect.height - top;
            if (dx < 0 || dy < 0 || dx > size || dy > size) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { dx, dy, x: settings.x, y: settings.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current,
              l = layers.current;
            if (!d || !l || !e.currentTarget.hasPointerCapture(e.pointerId))
              return;
            const rect = e.currentTarget.getBoundingClientRect(),
              size = l.stamp.width;
            d.x = clamp(
              ((((e.clientX - rect.left) * 1080) / rect.width - d.dx - 48) *
                100) /
                (984 - size)
            );
            d.y = clamp(
              ((((e.clientY - rect.top) * 1440) / rect.height - d.dy - 288) *
                100) /
                (808 - size)
            );
            compose(e.currentTarget, l, { ...settings, x: d.x, y: d.y });
          }}
          onLostPointerCapture={() => {
            const d = drag.current;
            drag.current = null;
            if (d) patch({ x: d.x, y: d.y });
          }}
        />
        <div className="qr-buttons">
          <small>
            Drag the QR to move it · Stall code <b>{data.manualCode}</b>
          </small>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            <p role="status">
              {ready ? '✓ Scan check passed' : 'Checking QR…'}
            </p>
          )}
          <div className="vd-actions">
            {ready && (
              <a
                className="solid"
                download={v.vendorId + '-stand.png'}
                href={poster}
              >
                <Download size={17} />
                Download stand
              </a>
            )}
            <button
              className="outline"
              disabled={!ready}
              onClick={() => window.print()}
            >
              <Printer size={17} />
              Print stand
            </button>
          </div>
          <a
            href={data.qrDataUrl}
            download={v.vendorId + '-check-in.png'}
            className="accent"
          >
            Download original QR
          </a>
        </div>
      </section>
      <section className="vd-box form">
        <h2>Design your stand</h2>
        <small>
          {listing(v) === 'Published'
            ? 'Check-ins enabled.'
            : 'Check-ins start after approval.'}{' '}
          {v.geofenceRadiusMeters} m radius · {v.checkInCooldownMinutes} min
          between visits
        </small>
        <div className="qr-layout">
          <label>
            QR size
            <input
              type="range"
              min="460"
              max="770"
              step="1"
              value={settings.size}
              onChange={(e) => patch({ size: Number(e.target.value) })}
            />
          </label>
          <div className="vd-pair">
            {(['x', 'y'] as const).map((key) => (
              <label key={key}>
                {key === 'x' ? 'Left / right' : 'Up / down'}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings[key]}
                  onChange={(e) => patch({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="outline"
            onClick={() => patch({ x: 50, y: 50 })}
          >
            Centre QR
          </button>
        </div>
        <b>Background</b>
        <div className="qr-themes">
          {themes.map(([name, a, b], i) => (
            <button
              key={name}
              aria-pressed={!settings.background && settings.theme === i}
              onClick={() => patch({ theme: i, background: '' })}
            >
              <span
                style={{
                  background:
                    [
                      'radial-gradient(circle at top right,#0002 24%,transparent 25%),radial-gradient(circle at bottom left,#0002 24%,transparent 25%),',
                      'repeating-linear-gradient(60deg,#fff4 0 6px,#0001 6px 12px),',
                      'repeating-radial-gradient(ellipse at 10% 120%, transparent 0 9px,#fff6 10px 11px),',
                      'repeating-conic-gradient(#fff3 0deg 6deg, transparent 6deg 14deg),',
                    ][i % 4] +
                    'linear-gradient(120deg,' +
                    a +
                    ',' +
                    b +
                    ')',
                }}
              />
              {name}
            </button>
          ))}
        </div>
        <label className="outline qr-upload">
          <ImagePlus size={17} />
          Use a device photo
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              if (e.target.files?.[0]) void background(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </label>
        {settings.background && (
          <>
            <label>
              Horizontal focus
              <input
                type="range"
                min={0}
                max={100}
                value={settings.focus}
                onChange={(e) => patch({ focus: Number(e.target.value) })}
              />
            </label>
            <label>
              Vertical focus
              <input
                type="range"
                min="0"
                max="100"
                value={settings.focusY}
                onChange={(e) => patch({ focusY: Number(e.target.value) })}
              />
            </label>
            <label>
              Background zoom
              <input
                type="range"
                min={1}
                max={2}
                step={0.1}
                value={settings.zoom}
                onChange={(e) => patch({ zoom: Number(e.target.value) })}
              />
            </label>
          </>
        )}
        <label>
          QR pattern
          <Choice
            value={settings.style}
            onChange={(e) => patch({ style: e.target.value })}
          >
            <option>Liquid</option>
            <option>Petal</option>
            <option>Pill</option>
            <option>Mosaic</option>
            <option>Classic</option>
            <option>Rounded</option>
            <option>Dots</option>
          </Choice>
        </label>
        <label className="tick">
          <input
            type="checkbox"
            checked={settings.mix}
            onChange={(e) => patch({ mix: e.target.checked })}
          />
          Blend two colours
        </label>
        <div className="vd-pair">
          <label>
            QR colour
            <input
              type="color"
              value={settings.ink}
              onChange={(e) => patch({ ink: e.target.value })}
            />
          </label>
          {settings.mix && (
            <label>
              Second colour
              <input
                type="color"
                value={settings.end}
                onChange={(e) => patch({ end: e.target.value })}
              />
            </label>
          )}
        </div>
        <small>
          Light colours darken automatically for scanning. Test your printed
          copy before displaying it.
        </small>
        <div className="vd-actions">
          <button className="outline" onClick={() => patch(defaults)}>
            <RotateCcw size={16} />
            Reset
          </button>
          <button
            className="solid"
            disabled={!ready}
            onClick={() => {
              try {
                localStorage.setItem(key, JSON.stringify(settings));
                say('Design saved on this device.');
              } catch {
                say('Device storage is full. Download the stand to keep it.');
              }
            }}
          >
            <Check size={17} />
            Save design
          </button>
        </div>
        {message && <p role="status">{message}</p>}
      </section>
    </div>
  );
}
