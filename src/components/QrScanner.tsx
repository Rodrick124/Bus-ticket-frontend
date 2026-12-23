// Reads a ticket's QR code with the camera. It uses the browser's own barcode reader where there is
// one, and otherwise jsQR, which loads only then. Typing the reference always works as well.
import { Camera, CameraOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../state/language.tsx';

type ScanState = 'off' | 'starting' | 'on' | 'denied' | 'noCamera' | 'unsupported' | 'failed';
type Reader = (video: HTMLVideoElement) => Promise<string | null>;

interface DetectorClass {
  new (options: { formats: string[] }): { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
  getSupportedFormats?: () => Promise<string[]>;
}

/** How often to look at the picture. Often enough to feel instant, without heating the phone. */
const SCAN_EVERY_MS = 200;
/** jsQR reads a smaller copy of the picture faster, and QR codes stay readable. */
const MAX_WIDTH = 640;

async function makeReader(): Promise<Reader> {
  const Detector = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Detector) {
    try {
      const formats = await Detector.getSupportedFormats?.();
      if (!formats || formats.includes('qr_code')) {
        const detector = new Detector({ formats: ['qr_code'] });
        return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
      }
    } catch {
      // Use jsQR instead.
    }
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('canvas');
  return async (video) => {
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (!width || !height) return null;
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

function problemOf(error: unknown): ScanState {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noCamera';
  return 'failed';
}

/** Calls `onCode` once with the code it reads, then turns the camera off. */
export function QrScanner({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<ScanState>('off');
  const stop = useRef<() => void>(() => {});
  const mounted = useRef(true);
  const found = useRef(onCode);
  found.current = onCode;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop.current();
    };
  }, []);

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setState('unsupported');
      return;
    }
    setState('starting');
    let stream: MediaStream;
    let read: Reader;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }, audio: false,
      });
    } catch (error) {
      if (mounted.current) setState(problemOf(error));
      return;
    }
    const element = video.current;
    let stopped = false;
    let timer = 0;
    const end = () => {
      stopped = true;
      window.clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      if (element) element.srcObject = null;
    };
    stop.current = end;
    if (!mounted.current || !element) {
      end();
      return;
    }
    try {
      element.srcObject = stream;
      await element.play();
      read = await makeReader();
    } catch {
      end();
      if (mounted.current) setState('failed');
      return;
    }
    setState('on');
    const look = async () => {
      if (stopped) return;
      const code = element.readyState >= 2 ? await read(element).catch(() => null) : null;
      if (stopped) return;
      if (code) {
        end();
        setState('off');
        found.current(code);
        return;
      }
      timer = window.setTimeout(look, SCAN_EVERY_MS);
    };
    look();
  }

  const running = state === 'on' || state === 'starting';
  const problem = ['denied', 'noCamera', 'unsupported', 'failed'].includes(state);
  return (
    <div className="grid gap-4">
      <div
        className={`relative mx-auto aspect-square w-full max-w-80 overflow-hidden rounded-2xl bg-ink ${running ? '' : 'hidden'}`}
      >
        <video ref={video} muted playsInline className="size-full object-cover" aria-hidden="true" />
        {/* A frame to aim with. */}
        <div className="pointer-events-none absolute inset-[15%] rounded-xl border-4 border-white/80" />
      </div>
      <p role="status" className={problem ? 'font-semibold' : 'text-ink-soft'}>
        {state === 'on' && t('ticketCheck.aim')}
        {state === 'starting' && t('ticketCheck.starting')}
        {problem && t(`cameraProblem.${state}`)}
      </p>
      {running
        ? (
          <button
            type="button"
            className="button button-quiet"
            onClick={() => {
              stop.current();
              setState('off');
            }}
          >
            <CameraOff size={18} aria-hidden="true" />
            {t('ticketCheck.stopCamera')}
          </button>
        )
        : (
          <button type="button" className="button" onClick={() => start()}>
            <Camera size={18} aria-hidden="true" />
            {t('ticketCheck.useCamera')}
          </button>
        )}
    </div>
  );
}
