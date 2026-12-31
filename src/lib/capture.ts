export interface CapturedImageResult {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
  width: number;
  height: number;
}

const MAX_CAPTURE_DIM = 1440;
const JPEG_QUALITY = 0.82;

function canvasToCapturedImage(canvas: HTMLCanvasElement): CapturedImageResult {
  const mimeType: 'image/jpeg' = 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, JPEG_QUALITY);
  const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  return {
    dataUrl,
    base64,
    mimeType,
    width: canvas.width,
    height: canvas.height,
  };
}

function scaledDimensions(srcW: number, srcH: number): { width: number; height: number } {
  if (srcW <= MAX_CAPTURE_DIM && srcH <= MAX_CAPTURE_DIM) {
    return { width: srcW, height: srcH };
  }
  const scale = Math.min(MAX_CAPTURE_DIM / srcW, MAX_CAPTURE_DIM / srcH);
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

/**
 * Grabs a single frame from the user's selected screen, window, or browser tab,
 * immediately stopping all media tracks so CPU and memory usage stay near zero.
 */
export async function captureScreenFrame(): Promise<CapturedImageResult> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    throw new Error(
      'Live screen capture is not supported in this browser context. You can paste an image (Ctrl/Cmd + V) or drop a screenshot instead.'
    );
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' } as MediaTrackConstraints,
      audio: false,
    });

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => {
        video
          .play()
          .then(() => {
            // Wait two frames so the compositor paints fresh pixels
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          })
          .catch(reject);
      };
      video.onerror = () => reject(new Error('Could not read video stream frame.'));
    });

    const { width, height } = scaledDimensions(video.videoWidth || 1280, video.videoHeight || 720);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas rendering context unavailable.');
    ctx.drawImage(video, 0, 0, width, height);

    video.srcObject = null;
    return canvasToCapturedImage(canvas);
  } finally {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
  }
}

export async function compressImageFile(file: File | Blob): Promise<CapturedImageResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const { width, height } = scaledDimensions(img.naturalWidth || 1280, img.naturalHeight || 720);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas rendering context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    return canvasToCapturedImage(canvas);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isLikelyUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return /^(https?:\/\/|github\.com\/)/i.test(trimmed);
}
