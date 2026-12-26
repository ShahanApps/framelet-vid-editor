import {
  VideoClip,
  VideoProjectSettings,
  getClipTimelineRanges,
  getEffectiveDuration,
  getTotalVideoDuration,
} from '../types/video';

const TRANSITION_DURATION = 0.6;

let grainPatternCanvas: HTMLCanvasElement | null = null;

function getGrainCanvas(): HTMLCanvasElement {
  if (grainPatternCanvas) return grainPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const g = c.getContext('2d');
  if (g) {
    const img = g.createImageData(c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 22;
    }
    g.putImageData(img, 0, 0);
  }
  grainPatternCanvas = c;
  return c;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function buildFilterString(settings: VideoProjectSettings): string {
  const b = Math.max(0.3, 1 + settings.brightness / 100);
  const c = Math.max(0.3, 1 + settings.contrast / 100);
  const s = Math.max(0, 1 + settings.saturation / 100);
  const parts: string[] = [
    `brightness(${b.toFixed(3)})`,
    `contrast(${c.toFixed(3)})`,
    `saturate(${s.toFixed(3)})`,
  ];

  if (settings.look === 'warm') {
    parts.push('sepia(18%)', 'saturate(1.1)');
  } else if (settings.look === 'cool') {
    parts.push('hue-rotate(-8deg)', 'saturate(0.88)', 'contrast(1.06)');
  } else if (settings.look === 'noir') {
    parts.push('grayscale(100%)', 'contrast(1.2)');
  }
  return parts.join(' ');
}

function drawCoverMedia(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  sourceW: number,
  sourceH: number,
  width: number,
  height: number,
  scale: number,
  offsetX: number,
  offsetY: number
) {
  if (!sourceW || !sourceH) return;
  const canvasRatio = width / height;
  const imgRatio = sourceW / sourceH;
  let drawW = width;
  let drawH = height;

  if (imgRatio > canvasRatio) {
    drawH = height;
    drawW = height * imgRatio;
  } else {
    drawW = width;
    drawH = width / imgRatio;
  }

  const finalW = drawW * scale;
  const finalH = drawH * scale;
  const x = (width - finalW) / 2 + offsetX;
  const y = (height - finalH) / 2 + offsetY;
  ctx.drawImage(source, x, y, finalW, finalH);
}

function drawSolidBackdrop(
  ctx: CanvasRenderingContext2D,
  color: string,
  width: number,
  height: number,
  progress: number
) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  const cx = width * (0.28 + progress * 0.44);
  const cy = height * 0.32;
  const rad = Math.max(width, height) * 0.72;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawClipLayer(
  ctx: CanvasRenderingContext2D,
  clip: VideoClip,
  clipIndex: number,
  localTime: number,
  width: number,
  height: number,
  settings: VideoProjectSettings,
  imageCache: Map<string, HTMLImageElement>,
  videoCache: Map<string, HTMLVideoElement>,
  alpha: number
) {
  if (alpha <= 0.001) return;

  const effDur = getEffectiveDuration(clip);
  const progress = Math.max(0, Math.min(1, localTime / Math.max(0.1, effDur)));
  const eased = easeInOutQuad(progress);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

  ctx.save();
  ctx.filter = buildFilterString(settings);

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  if (clip.kind === 'image') {
    if (settings.motion === 'zoom') {
      const zoomIn = clipIndex % 2 === 0;
      scale = zoomIn ? 1.0 + eased * 0.09 : 1.09 - eased * 0.09;
    } else if (settings.motion === 'pan') {
      scale = 1.09;
      const dir = clipIndex % 2 === 0 ? 1 : -1;
      offsetX = (eased - 0.5) * width * 0.06 * dir;
      offsetY = (eased - 0.5) * height * 0.015 * -dir;
    }
  }

  if (clip.kind === 'video' && clip.src) {
    const vid = videoCache.get(clip.src);
    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
      drawCoverMedia(ctx, vid, vid.videoWidth, vid.videoHeight, width, height, 1, 0, 0);
    } else if (clip.thumbnailUrl) {
      const thumb = imageCache.get(clip.thumbnailUrl);
      if (thumb && thumb.complete && thumb.naturalWidth > 0) {
        drawCoverMedia(
          ctx,
          thumb,
          thumb.naturalWidth,
          thumb.naturalHeight,
          width,
          height,
          1,
          0,
          0
        );
      } else {
        drawSolidBackdrop(ctx, clip.solidColor, width, height, progress);
      }
    } else {
      drawSolidBackdrop(ctx, clip.solidColor, width, height, progress);
    }
  } else if (clip.kind === 'image' && clip.src) {
    const img = imageCache.get(clip.src);
    if (img && img.complete && img.naturalWidth > 0) {
      drawCoverMedia(
        ctx,
        img,
        img.naturalWidth,
        img.naturalHeight,
        width,
        height,
        scale,
        offsetX,
        offsetY
      );
    } else {
      drawSolidBackdrop(ctx, clip.solidColor, width, height, progress);
    }
  } else {
    drawSolidBackdrop(ctx, clip.solidColor || '#18181b', width, height, progress);
  }
  ctx.restore();

  // Subtle color look wash
  if (settings.look === 'warm') {
    ctx.fillStyle = 'rgba(242, 183, 5, 0.05)';
    ctx.fillRect(0, 0, width, height);
  } else if (settings.look === 'cool') {
    ctx.fillStyle = 'rgba(90, 150, 235, 0.06)';
    ctx.fillRect(0, 0, width, height);
  }

  // Contrast scrim for text
  const hasText = Boolean(clip.title.trim() || clip.caption.trim());
  if (clip.scrim && hasText) {
    if (clip.textAlign === 'bottom-left') {
      const scrim = ctx.createLinearGradient(0, height * 0.35, 0, height);
      scrim.addColorStop(0, 'rgba(8, 8, 10, 0)');
      scrim.addColorStop(0.55, 'rgba(8, 8, 10, 0.44)');
      scrim.addColorStop(1, 'rgba(8, 8, 10, 0.82)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    } else if (clip.textAlign === 'top-left') {
      const scrim = ctx.createLinearGradient(0, 0, 0, height * 0.65);
      scrim.addColorStop(0, 'rgba(8, 8, 10, 0.8)');
      scrim.addColorStop(0.5, 'rgba(8, 8, 10, 0.35)');
      scrim.addColorStop(1, 'rgba(8, 8, 10, 0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = 'rgba(8, 8, 10, 0.46)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Text overlay with smooth settle
  if (hasText) {
    const enterT = easeOutCubic(localTime / 0.55);
    const exitWindow = Math.min(0.4, effDur * 0.2);
    const remaining = effDur - localTime;
    const exitT = remaining < exitWindow ? Math.max(0, remaining / exitWindow) : 1;
    const textAlpha = Math.min(enterT, exitT);
    const slideY = (1 - enterT) * (height * 0.02);

    const isPortrait = height > width;
    const padX = isPortrait ? width * 0.09 : width * 0.065;
    const padY = isPortrait ? height * 0.09 : height * 0.09;
    const maxW = isPortrait ? width * 0.82 : width * 0.62;

    const titleSize = isPortrait ? Math.round(width * 0.088) : Math.round(height * 0.095);
    const captionSize = isPortrait ? Math.round(width * 0.04) : Math.round(height * 0.036);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha * textAlpha));
    ctx.textBaseline = 'top';

    ctx.font = `600 ${titleSize}px "Bricolage Grotesque", system-ui, sans-serif`;
    const titleLines = wrapText(ctx, clip.title, maxW, 2);
    const titleLineH = titleSize * 1.06;

    ctx.font = `400 ${captionSize}px "DM Sans", system-ui, sans-serif`;
    const captionLines = wrapText(ctx, clip.caption, maxW, 2);
    const captionLineH = captionSize * 1.38;

    const gap =
      titleLines.length > 0 && captionLines.length > 0 ? Math.round(captionSize * 0.6) : 0;
    const blockH =
      titleLines.length * titleLineH + gap + captionLines.length * captionLineH;

    let startY = height - padY - blockH;
    let x = padX;
    if (clip.textAlign === 'top-left') {
      startY = padY;
      ctx.textAlign = 'left';
    } else if (clip.textAlign === 'center') {
      startY = (height - blockH) / 2;
      x = width / 2;
      ctx.textAlign = 'center';
    } else {
      ctx.textAlign = 'left';
    }
    startY += slideY;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 3;

    if (titleLines.length > 0) {
      ctx.font = `600 ${titleSize}px "Bricolage Grotesque", system-ui, sans-serif`;
      ctx.fillStyle = '#fafaf9';
      titleLines.forEach((line, idx) => ctx.fillText(line, x, startY + idx * titleLineH));
    }
    if (captionLines.length > 0) {
      const capY = startY + titleLines.length * titleLineH + gap;
      ctx.font = `400 ${captionSize}px "DM Sans", system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(244, 244, 245, 0.88)';
      captionLines.forEach((line, idx) => ctx.fillText(line, x, capY + idx * captionLineH));
    }
    ctx.restore();
  }

  ctx.restore();
}

export function renderVideoComposition(
  ctx: CanvasRenderingContext2D,
  clips: VideoClip[],
  time: number,
  settings: VideoProjectSettings,
  imageCache: Map<string, HTMLImageElement>,
  videoCache: Map<string, HTMLVideoElement>
): { activeClipIndex: number; localTime: number; totalDuration: number } {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#0b0b0d';
  ctx.fillRect(0, 0, width, height);

  if (clips.length === 0) {
    return { activeClipIndex: 0, localTime: 0, totalDuration: 0 };
  }

  const totalDuration = getTotalVideoDuration(clips);
  const clamped = Math.max(0, Math.min(time, Math.max(0, totalDuration - 0.0001)));
  const ranges = getClipTimelineRanges(clips);

  let activeIdx = 0;
  for (let i = 0; i < ranges.length; i++) {
    if (clamped >= ranges[i].start) activeIdx = i;
  }

  const activeClip = clips[activeIdx];
  const localTime = clamped - ranges[activeIdx].start;
  const effDur = ranges[activeIdx].effectiveDuration;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const canFade =
    settings.transition === 'crossfade' &&
    clips.length > 1 &&
    activeIdx < clips.length - 1;
  const fadeWindow = Math.min(TRANSITION_DURATION, effDur * 0.3);
  const remaining = effDur - localTime;

  if (canFade && remaining < fadeWindow) {
    const fadeProgress = 1 - Math.max(0, remaining / fadeWindow);
    drawClipLayer(
      ctx,
      activeClip,
      activeIdx,
      localTime,
      width,
      height,
      settings,
      imageCache,
      videoCache,
      1
    );
    drawClipLayer(
      ctx,
      clips[activeIdx + 1],
      activeIdx + 1,
      0,
      width,
      height,
      settings,
      imageCache,
      videoCache,
      fadeProgress
    );
  } else {
    drawClipLayer(
      ctx,
      activeClip,
      activeIdx,
      localTime,
      width,
      height,
      settings,
      imageCache,
      videoCache,
      1
    );
  }

  // Optional animated 35mm film grain
  if (settings.filmGrain) {
    const grain = getGrainCanvas();
    const ox = Math.floor((time * 173) % 160);
    const oy = Math.floor((time * 241) % 160);
    ctx.save();
    const pat = ctx.createPattern(grain, 'repeat');
    if (pat) {
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(ox, oy, width, height);
    }
    ctx.restore();
  }

  return { activeClipIndex: activeIdx, localTime, totalDuration };
}
