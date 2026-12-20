import jsQR from 'jsqr';
import { useCallback, useEffect, useRef, useState } from 'react';
import { extractDealCode } from '../lib/validation';

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

const SCAN_INTERVAL_MS = 150;

function cameraErrorMessage(err: unknown): string {
  // Match on the name, not `instanceof Error`: DOMException from another realm is not an Error instance.
  const name = typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera permission was denied. Allow camera access in your browser, or enter the code manually.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device. Enter the code manually.';
  if (name === 'NotReadableError') return 'The camera is in use by another app. Close it and try again, or enter the code manually.';
  return 'Could not start the camera. Enter the code manually.';
}

/**
 * Camera QR scanner. Uses the browser's BarcodeDetector when it exists and falls back to jsQR.
 * The camera starts only when the dealer asks for it and is always released on stop or unmount.
 */
export function QrScanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number>(0);
  const runRef = useRef(0);
  const [state, setState] = useState<'idle' | 'starting' | 'scanning'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const supported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const release = useCallback(() => {
    runRef.current += 1; // invalidates any scan loop still in flight
    window.clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => release, [release]);

  const stop = useCallback(() => {
    release();
    setState('idle');
  }, [release]);

  async function start() {
    setMessage(null);
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        release();
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        /* autoplay can be blocked; the muted, playsInline video still renders frames */
      }
      setState('scanning');
      loop(++runRef.current, video);
    } catch (err) {
      release();
      setState('idle');
      setMessage(cameraErrorMessage(err));
    }
  }

  function loop(run: number, video: HTMLVideoElement) {
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    const detector = Detector ? new Detector({ formats: ['qr_code'] }) : null;
    const canvas = document.createElement('canvas');

    const tick = async () => {
      if (run !== runRef.current) return;
      let raw: string | null = null;
      try {
        if (video.readyState >= 2) {
          if (detector) {
            raw = (await detector.detect(video))[0]?.rawValue ?? null;
          } else {
            const scale = Math.min(1, 640 / (video.videoWidth || 640));
            canvas.width = Math.max(1, Math.round((video.videoWidth || 640) * scale));
            canvas.height = Math.max(1, Math.round((video.videoHeight || 480) * scale));
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
              raw = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
            }
          }
        }
      } catch {
        /* a single unreadable frame is normal; keep scanning */
      }
      if (run !== runRef.current) return;
      if (raw) {
        const code = extractDealCode(raw);
        if (code) {
          stop();
          onCode(code);
          return;
        }
        setMessage('That QR code is not a BulkBuy deal code. Point the camera at the buyer\'s BulkBuy code.');
      }
      timerRef.current = window.setTimeout(tick, SCAN_INTERVAL_MS);
    };
    void tick();
  }

  if (!supported) {
    return (
      <p className="d-notice" role="status">
        Camera scanning is not available in this browser or on this connection (it needs https or localhost). Enter the code manually instead.
      </p>
    );
  }

  return (
    <div className="d-scanner">
      <div className={state === 'scanning' ? 'd-scanner__view is-live' : 'd-scanner__view'}>
        <video ref={videoRef} muted playsInline aria-label="Camera preview" />
        {state !== 'scanning' && <p className="d-scanner__idle">{state === 'starting' ? 'Starting camera...' : 'Camera is off'}</p>}
        {state === 'scanning' && <span className="d-scanner__frame" aria-hidden="true" />}
      </div>
      {message && <p className="d-alert" role="alert">{message}</p>}
      {state === 'scanning' && <p className="d-hint" role="status">Hold the buyer's QR code inside the frame.</p>}
      {state === 'idle' || state === 'starting' ? (
        <button type="button" className="d-btn" onClick={start} disabled={state === 'starting'}>
          {state === 'starting' ? 'Starting camera...' : 'Start camera'}
        </button>
      ) : (
        <button type="button" className="d-btn d-btn--ghost" onClick={stop}>Stop camera</button>
      )}
    </div>
  );
}
