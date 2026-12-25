import { useState, useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { mediaUrl, type Asset, type Placement } from '../media';
import { authorizedFetch } from '../lib/api';
import { isReduced } from '../lib/motion';
import './media.css';

export function Visual({
  item,
  vendor,
  privateView = false,
}: {
  item: Asset;
  vendor: string;
  privateView?: boolean;
}) {
  const src = mediaUrl(vendor, item.id);
  const [url, set] = useState(privateView ? '' : src);
  const [error, fail] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!privateView) return;
    let active = true,
      blob = '';
    const ctrl = new AbortController();
    authorizedFetch(src, { signal: ctrl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const content = await r.blob();
        if (active) {
          blob = URL.createObjectURL(content);
          set(blob);
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      ctrl.abort();
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [src, privateView]);
  useEffect(() => {
    const el = video.current;
    if (!el || !url) return;
    let visible = false;
    const play = () => {
      if (!visible || document.hidden) el.pause();
      else if (
        item.autoplay &&
        !isReduced() &&
        !(navigator as Navigator & { connection?: { saveData?: boolean } })
          .connection?.saveData
      ) {
        el.muted = true;
        void el.play().catch(() => {});
      }
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.55;
        play();
      },
      { threshold: [0, 0.55] }
    );
    observer.observe(el);
    document.addEventListener('visibilitychange', play);
    return () => {
      el.pause();
      observer.disconnect();
      document.removeEventListener('visibilitychange', play);
    };
  }, [url, item.autoplay]);
  const style = {
    objectPosition: item.focus + '% 50%',
    scale: String(item.zoom),
  };
  return (
    <div
      data-frame={item.theme||'plain'}
      className={'studio-visual shape-' + item.shape + ' motion-' + item.motion}
    >
      {error ? (
        <span>Media unavailable</span>
      ) : !url ? (
        <span>Loading preview…</span>
      ) : item.type.startsWith('video') ? (
        <video
          ref={video}
          controls
          muted
          playsInline
          loop={item.autoplay}
          preload="metadata"
          src={url}
          style={{ objectPosition: style.objectPosition }}
          aria-label={item.caption || 'Stall video'}
          onError={() => fail(true)}
        />
      ) : (
        <img
          src={url}
          loading="lazy"
          alt={item.caption || 'Stall photo'}
          style={style}
          onError={() => fail(true)}
        />
      )}
    </div>
  );
}
export function Showcase({
  items = [],
  vendor,
  placement,
  children,
  privateView = false,
}: {
  items?: Asset[];
  vendor: string;
  placement: Placement;
  children?: ReactNode;
  privateView?: boolean;
}) {
  const [at, choose] = useState(0);
  const group = items.filter((i) => i.visible && i.placement === placement);
  if (!group.length) return <>{children}</>;
  const index = at % group.length,
    item = group[index];
  return (
    <div data-frame={item.theme||'plain'} className={'showcase show-' + placement}>
      <Visual
        key={item.id}
        item={item}
        vendor={vendor}
        privateView={privateView}
      />
      {(item.caption || group.length > 1) && (
        <div className="media-caption">
          <span>{item.caption}</span>
          {group.length > 1 && (
            <>
              <button
                aria-label="Previous media"
                onClick={() =>
                  choose((index + group.length - 1) % group.length)
                }
              >
                <ChevronLeft size={16} />
              </button>
              {index + 1}/{group.length}
              <button aria-label="Next media" onClick={() => choose(index + 1)}>
                <ChevronRight size={16} />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
