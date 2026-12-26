export interface VideoProbeResult {
  duration: number;
  width: number;
  height: number;
  thumbnailUrl: string | null;
}

export function probeVideoFile(url: string): Promise<VideoProbeResult> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };

    const fail = () => {
      cleanup();
      reject(new Error('Could not read this video file. Try MP4 or WebM.'));
    };

    video.addEventListener(
      'error',
      fail,
      { once: true }
    );

    video.addEventListener(
      'loadedmetadata',
      () => {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;

        // Capture a quick thumbnail frame near 10% into the clip
        const captureAt = Math.min(duration * 0.12, Math.max(0, duration - 0.1));
        video.addEventListener(
          'seeked',
          () => {
            let thumbnailUrl: string | null = null;
            try {
              const canvas = document.createElement('canvas');
              const maxW = 320;
              const scale = Math.min(1, maxW / width);
              canvas.width = Math.max(1, Math.round(width * scale));
              canvas.height = Math.max(1, Math.round(height * scale));
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                thumbnailUrl = canvas.toDataURL('image/jpeg', 0.72);
              }
            } catch {
              thumbnailUrl = null;
            }
            cleanup();
            resolve({ duration, width, height, thumbnailUrl });
          },
          { once: true }
        );

        try {
          video.currentTime = captureAt;
        } catch {
          cleanup();
          resolve({ duration, width, height, thumbnailUrl: null });
        }
      },
      { once: true }
    );

    video.src = url;
  });
}

export function loadImageCached(
  url: string,
  cache: Map<string, HTMLImageElement>
): Promise<HTMLImageElement | null> {
  const existing = cache.get(url);
  if (existing) {
    if (existing.complete) return Promise.resolve(existing);
    return new Promise((resolve) => {
      existing.addEventListener('load', () => resolve(existing), { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
    });
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cache.set(url, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
    cache.set(url, img);
  });
}

export function createVideoElement(url: string): HTMLVideoElement {
  const v = document.createElement('video');
  v.src = url;
  v.preload = 'auto';
  v.playsInline = true;
  v.crossOrigin = 'anonymous';
  v.muted = true;
  return v;
}
