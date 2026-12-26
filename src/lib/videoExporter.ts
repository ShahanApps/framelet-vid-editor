import {
  VideoClip,
  VideoProjectSettings,
  getClipTimelineRanges,
  getTotalVideoDuration,
  getVideoDimensions,
} from '../types/video';
import { AmbientPadController } from './videoAudio';
import { createVideoElement, loadImageCached } from './videoMedia';
import { renderVideoComposition } from './videoRenderer';

export interface VideoExportResult {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
}

function pickSupportedMimeType(): { mimeType: string; extension: string } {
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  if (typeof MediaRecorder === 'undefined') return { mimeType: '', extension: 'webm' };
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', extension: 'webm' };
}

export function exportVideoProject(options: {
  clips: VideoClip[];
  settings: VideoProjectSettings;
  imageCache: Map<string, HTMLImageElement>;
  onProgress: (pct: number, currentSec: number, totalSec: number) => void;
  signal: AbortSignal;
}): Promise<VideoExportResult> {
  const { clips, settings, imageCache, onProgress, signal } = options;

  return new Promise((resolve, reject) => {
    if (typeof MediaRecorder === 'undefined') {
      reject(new Error('Your browser does not support video export.'));
      return;
    }

    const totalDuration = getTotalVideoDuration(clips);
    if (clips.length === 0 || totalDuration <= 0) {
      reject(new Error('Add at least one clip before exporting.'));
      return;
    }

    const run = async () => {
      // Preload images
      const imgUrls = clips
        .filter((c) => c.kind === 'image' && c.src)
        .map((c) => c.src as string);
      await Promise.all(imgUrls.map((u) => loadImageCached(u, imageCache)));

      // Dedicated offscreen video elements for deterministic export playback
      const exportVideos = new Map<string, HTMLVideoElement>();
      for (const clip of clips) {
        if (clip.kind === 'video' && clip.src && !exportVideos.has(clip.src)) {
          const v = createVideoElement(clip.src);
          exportVideos.set(clip.src, v);
        }
      }

      if (signal.aborted) {
        reject(new DOMException('Export canceled', 'AbortError'));
        return;
      }

      const { width, height } = getVideoDimensions(settings.aspectRatio);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Unable to initialize export canvas.'));
        return;
      }

      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Optional audio mixing (ambient pad or uploaded music track)
      let audioCtx: AudioContext | null = null;
      let ambientPad: AmbientPadController | null = null;
      let musicEl: HTMLAudioElement | null = null;

      if (settings.ambientAudio || settings.musicUrl) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          const dest = audioCtx.createMediaStreamDestination();

          if (settings.musicUrl) {
            musicEl = new Audio(settings.musicUrl);
            musicEl.crossOrigin = 'anonymous';
            musicEl.volume = settings.musicVolume;
            musicEl.loop = true;
            try {
              const srcNode = audioCtx.createMediaElementSource(musicEl);
              srcNode.connect(dest);
              void musicEl.play();
            } catch {
              // ignore if audio cannot be mixed
            }
          } else if (settings.ambientAudio) {
            ambientPad = new AmbientPadController();
            ambientPad.start(0, audioCtx, dest);
          }

          tracks.push(...dest.stream.getAudioTracks());
        }
      }

      const combinedStream = new MediaStream(tracks);
      const picked = pickSupportedMimeType();
      const opts: MediaRecorderOptions = picked.mimeType
        ? { mimeType: picked.mimeType, videoBitsPerSecond: 4_500_000 }
        : { videoBitsPerSecond: 4_500_000 };

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(combinedStream, opts);
      } catch {
        recorder = new MediaRecorder(combinedStream);
      }

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const ranges = getClipTimelineRanges(clips);
      let rafId = 0;
      let activeVideoSrc: string | null = null;

      const cleanup = () => {
        if (rafId) cancelAnimationFrame(rafId);
        exportVideos.forEach((v) => {
          v.pause();
          v.removeAttribute('src');
        });
        exportVideos.clear();
        if (musicEl) {
          musicEl.pause();
          musicEl = null;
        }
        if (ambientPad) {
          ambientPad.stop();
          ambientPad.dispose(false);
        }
        if (audioCtx) {
          void audioCtx.close();
          audioCtx = null;
        }
        canvasStream.getTracks().forEach((t) => t.stop());
      };

      const onAbort = () => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        cleanup();
        reject(new DOMException('Export canceled', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });

      recorder.onerror = () => {
        signal.removeEventListener('abort', onAbort);
        cleanup();
        reject(new Error('Recording failed during export.'));
      };

      recorder.onstop = () => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) return;
        const mimeType = recorder.mimeType || picked.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
        cleanup();
        resolve({ blob, url, mimeType, extension, sizeBytes: blob.size });
      };

      // Sync first video clip if needed
      const syncVideo = (idx: number, localTime: number) => {
        const clip = clips[idx];
        if (clip.kind !== 'video' || !clip.src) {
          if (activeVideoSrc) {
            exportVideos.get(activeVideoSrc)?.pause();
            activeVideoSrc = null;
          }
          return;
        }
        const vid = exportVideos.get(clip.src);
        if (!vid) return;
        if (activeVideoSrc !== clip.src) {
          if (activeVideoSrc) exportVideos.get(activeVideoSrc)?.pause();
          activeVideoSrc = clip.src;
          vid.playbackRate = clip.speed || 1;
          try {
            vid.currentTime = clip.trimStart + localTime * (clip.speed || 1);
          } catch {
            // ignore
          }
          void vid.play().catch(() => undefined);
        } else {
          const desired = clip.trimStart + localTime * (clip.speed || 1);
          if (Math.abs(vid.currentTime - desired) > 0.35) {
            try {
              vid.currentTime = desired;
            } catch {
              // ignore
            }
          }
          if (vid.paused) void vid.play().catch(() => undefined);
        }
      };

      syncVideo(0, 0);
      renderVideoComposition(ctx, clips, 0, settings, imageCache, exportVideos);
      recorder.start(100);
      const startStamp = performance.now();

      const tick = (now: number) => {
        if (signal.aborted) return;
        const elapsed = (now - startStamp) / 1000;
        const clamped = Math.min(elapsed, totalDuration);

        // Locate clip index & local time for video sync
        let idx = 0;
        for (let i = 0; i < ranges.length; i++) {
          if (clamped >= ranges[i].start) idx = i;
        }
        syncVideo(idx, clamped - ranges[idx].start);

        const { activeClipIndex } = renderVideoComposition(
          ctx,
          clips,
          clamped,
          settings,
          imageCache,
          exportVideos
        );
        ambientPad?.setClip(activeClipIndex);
        onProgress(Math.min(100, (clamped / totalDuration) * 100), clamped, totalDuration);

        if (elapsed >= totalDuration) {
          window.setTimeout(() => {
            if (!signal.aborted && recorder.state !== 'inactive') recorder.stop();
          }, 120);
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    };

    void run().catch(reject);
  });
}

export function formatVideoFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
