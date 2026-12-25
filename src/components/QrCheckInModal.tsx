import { useEffect, useRef, useState } from 'react';
import { Camera, MapPin, ScanLine, CircleCheck } from 'lucide-react';
import { Vendor } from '../model';
import { gps, post } from '../lib/api';
import { Sheet } from './Shell';
import { readStallQr } from '../utils/checkin';

export default function Scan({
  v,
  loggedIn,
  login,
  close,
  complete,
}: {
  v: Vendor;
  loggedIn: boolean;
  login: () => void;
  close: () => void;
  complete: () => void;
}) {
  const [scanned, setScanned] = useState(false);
  const [token, setToken] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [camera, show] = useState(true),
    [streaming, ready] = useState(false);
  const valid = scanned ? Boolean(token) : /^[0-9]{4}$/.test(token);
  const video = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!camera) return;
    let stopped = false,
      stream: MediaStream | undefined,
      timer: number;
    const view = video.current!;
    ready(false);
    function stop() {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      stream?.getTracks().forEach((t) => t.stop());
      if (view) view.srcObject = null;
    }
    function problem(msg: string) {
      if (stopped) return;
      stop();
      show(false);
      fail(msg);
    }
    const timeout = window.setTimeout(
      () =>
        problem(
          'Camera took too long. Check permissions and retry, or enter the stall code.'
        ),
      16000
    );
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        problem(
          'Camera access needs HTTPS or localhost. You can enter the stall code instead.'
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
          },
          audio: false,
        });
        if (stopped || !view) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream
          .getVideoTracks()[0]
          ?.addEventListener(
            'ended',
            () => problem('Camera disconnected. Try again.'),
            { once: true }
          );
        view.srcObject = stream;
        await view.play();
      } catch (e) {
        problem(
          (e as DOMException).name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in site settings or enter the stall code.'
            : 'Couldn’t start the camera. Close other camera apps or enter the stall code.'
        );
        return;
      }
      if (stopped) return;
      try {
        const { default: decode } = await import('jsqr');
        if (stopped) return;
        const canvas = document.createElement('canvas'),
          ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw Error();
        const read = () => {
          if (stopped) return;
          try {
            if (
              !document.hidden &&
              view.readyState >= 2 &&
              view.videoWidth &&
              view.videoHeight
            ) {
              // Match the centre crop of the full-bleed object-fit camera.
              const scale = Math.max(
                view.clientWidth / view.videoWidth,
                view.clientHeight / view.videoHeight
              );
              const size = scale
                ? Math.min(view.clientWidth, view.clientHeight) / scale
                : Math.min(view.videoWidth, view.videoHeight);
              const pixels = Math.min(576, Math.round(size));
              if (canvas.width !== pixels || canvas.height !== pixels) {
                canvas.width = pixels;
                canvas.height = pixels;
              }
              ctx.drawImage(
                view,
                (view.videoWidth - size) / 2,
                (view.videoHeight - size) / 2,
                size,
                size,
                0,
                0,
                pixels,
                pixels
              );
              const code = decode(
                ctx.getImageData(0, 0, pixels, pixels).data,
                pixels,
                pixels,
                { inversionAttempts: 'dontInvert' }
              );
              if (code) {
                const value = readStallQr(code.data, v.vendorId);
                if (!value) {
                  problem(
                    'This QR doesn’t match the stall. Try the Snackit QR at this counter.'
                  );
                  return;
                }
                stop();
                setScanned(true);
                setToken(value);
                show(false);
                fail('');
                return;
              }
            }
            timer = window.setTimeout(read, 180);
          } catch {
            problem(
              'Camera frame unavailable. Retry or enter the code manually.'
            );
          }
        };
        clearTimeout(timeout);
        ready(true);
        read();
      } catch {
        problem('Scanner could not load. Retry or enter the code manually.');
      }
    }
    const pause = () => {
      if (document.hidden)
        problem('Camera paused. Tap Scan QR code to restart.');
    };
    document.addEventListener('visibilitychange', pause);
    void start();
    return () => {
      document.removeEventListener('visibilitychange', pause);
      stop();
    };
  }, [camera, v.vendorId]);
  return (
    <Sheet
      immersive={camera}
      title={camera ? 'Scan stall QR' : 'Check in at the stall'}
      close={close}
    >
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !valid || camera) return;
          if (!loggedIn) {
            login();
            return;
          }
          wait(true);
          fail('');
          try {
            const c = await gps();
            if (!alive.current) return;
            await post('visits/verify-qr', {
              vendorId: v.vendorId,
              ...(scanned ? { qrToken: token } : { manualCode: token }),
              customerLat: c.latitude,
              customerLng: c.longitude,
            });
            if (alive.current) complete();
          } catch (e) {
            fail((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        <b className="sn-counter">{v.businessName}</b>
        {camera ? (
          <div className="sn-scanner">
            <video ref={video} playsInline autoPlay muted />
            <div className="sn-reticle" aria-hidden="true">
              <i />
            </div>
            <small role="status">
              {streaming
                ? 'Align the stall QR inside the frame'
                : 'Opening camera…'}
            </small>
          </div>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {!camera && !scanned && (
          <label>
            4-digit stall code
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]{4}"
              style={{
                fontSize: '1.6rem',
                textAlign: 'center',
                letterSpacing: '.4em',
                fontWeight: 700,
              }}
              maxLength={4}
              disabled={busy}
              autoComplete="off"
              value={token}
              placeholder="0000"
              onChange={(e) => {
                fail('');
                setToken(e.target.value.replace(/[^0-9]/g, '').slice(0, 4));
              }}
              required
            />
          </label>
        )}
        {valid && (
          <small className="sn-code">
            <CircleCheck size={16} /> Code ready for verification
          </small>
        )}
        <button
          type="button"
          className="outline"
          disabled={busy}
          onClick={() => {
            fail('');
            setScanned(false);
            setToken('');
            ready(false);
            show(!camera);
          }}
        >
          {camera ? <ScanLine size={18} /> : <Camera size={18} />}
          {camera ? 'Enter code instead' : 'Scan QR code'}
        </button>
        <small className="muted sn-camera-note">
          Verification uses your location within {v.geofenceRadiusMeters || 150}{' '}
          m of the stall. Camera frames stay on your device.
        </small>
        {!camera && (
          <button className="solid" disabled={busy || !valid}>
            <MapPin size={17} />
            {busy
              ? 'Checking location…'
              : loggedIn
                ? 'Verify visit'
                : 'Log in to verify visit'}
          </button>
        )}
      </form>
    </Sheet>
  );
}
