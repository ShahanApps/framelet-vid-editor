import { CROP_RATIOS, ExportFormat, PhotoEdits } from '../types/photo';

let cachedGrainCanvas: HTMLCanvasElement | null = null;

function getGrainCanvas(): HTMLCanvasElement {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const c = document.createElement('canvas');
  c.width = 200;
  c.height = 200;
  const g = c.getContext('2d');
  if (g) {
    const data = g.createImageData(c.width, c.height);
    for (let i = 0; i < data.data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      data.data[i] = v;
      data.data[i + 1] = v;
      data.data[i + 2] = v;
      data.data[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
  }
  cachedGrainCanvas = c;
  return c;
}

export function buildCssFilterString(edits: PhotoEdits): string {
  const b = Math.max(0.2, 1 + edits.brightness / 100);
  const c = Math.max(0.2, 1 + edits.contrast / 100);
  const s = Math.max(0, 1 + edits.saturation / 100);
  const parts: string[] = [
    `brightness(${b.toFixed(3)})`,
    `contrast(${c.toFixed(3)})`,
    `saturate(${s.toFixed(3)})`,
  ];
  if (edits.blur > 0) {
    parts.push(`blur(${edits.blur.toFixed(1)}px)`);
  }
  return parts.join(' ');
}

export function getOutputDimensions(
  naturalWidth: number,
  naturalHeight: number,
  edits: PhotoEdits
): { width: number; height: number } {
  const rotated = edits.rotation === 90 || edits.rotation === 270;
  const baseW = rotated ? naturalHeight : naturalWidth;
  const baseH = rotated ? naturalWidth : naturalHeight;

  const entry = CROP_RATIOS.find((r) => r.id === edits.cropRatio);
  if (!entry || entry.ratio === null) {
    return { width: baseW, height: baseH };
  }

  const targetRatio = entry.ratio;
  const baseRatio = baseW / baseH;

  if (baseRatio > targetRatio) {
    return {
      width: Math.max(1, Math.round(baseH * targetRatio)),
      height: Math.max(1, Math.round(baseH)),
    };
  }
  return {
    width: Math.max(1, Math.round(baseW)),
    height: Math.max(1, Math.round(baseW / targetRatio)),
  };
}

export function renderPhotoToCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  edits: PhotoEdits,
  targetWidth: number,
  targetHeight: number,
  options?: { bypassEdits?: boolean }
) {
  const bypass = options?.bypassEdits ?? false;

  ctx.save();
  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.fillStyle = '#0b0b0d';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const rotated = !bypass && (edits.rotation === 90 || edits.rotation === 270);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const effW = rotated ? ih : iw;
  const effH = rotated ? iw : ih;

  // Cover scale to fill target crop canvas
  const coverScale = Math.max(targetWidth / effW, targetHeight / effH);
  const zoom = bypass ? 1 : Math.max(1, edits.zoom);
  const finalScale = coverScale * zoom;

  const drawW = effW * finalScale;
  const drawH = effH * finalScale;

  // Safe pan bounds so edges never show black gaps
  const maxPanX = Math.max(0, (drawW - targetWidth) / 2);
  const maxPanY = Math.max(0, (drawH - targetHeight) / 2);
  const shiftX = bypass ? 0 : -edits.panX * maxPanX;
  const shiftY = bypass ? 0 : -edits.panY * maxPanY;

  // Draw base image with filter, rotation, flip, zoom, pan
  ctx.save();
  if (!bypass) {
    ctx.filter = buildCssFilterString(edits);
  } else {
    ctx.filter = 'none';
  }
  ctx.translate(targetWidth / 2 + shiftX, targetHeight / 2 + shiftY);
  if (!bypass) {
    ctx.rotate((edits.rotation * Math.PI) / 180);
    ctx.scale(edits.flipX ? -1 : 1, edits.flipY ? -1 : 1);
  }
  ctx.drawImage(
    img,
    -(iw * finalScale) / 2,
    -(ih * finalScale) / 2,
    iw * finalScale,
    ih * finalScale
  );
  ctx.restore();

  if (bypass) {
    ctx.restore();
    return;
  }

  // Temperature / Warmth tint overlay
  if (edits.warmth !== 0) {
    const strength = Math.min(0.28, Math.abs(edits.warmth) / 360);
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle =
      edits.warmth > 0
        ? `rgba(255, 168, 72, ${strength})`
        : `rgba(88, 166, 255, ${strength})`;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.restore();
  }

  // Matte fade overlay (lifted blacks)
  if (edits.fade > 0) {
    const alpha = Math.min(0.38, (edits.fade / 100) * 0.34);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgba(38, 38, 44, ${alpha * 1.4})`;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.restore();
  }

  // Vignette
  if (edits.vignette > 0) {
    const intensity = Math.min(0.85, (edits.vignette / 100) * 0.8);
    const vig = ctx.createRadialGradient(
      targetWidth / 2,
      targetHeight / 2,
      Math.min(targetWidth, targetHeight) * 0.28,
      targetWidth / 2,
      targetHeight / 2,
      Math.max(targetWidth, targetHeight) * 0.74
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, `rgba(6, 6, 8, ${intensity})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }

  // Film grain
  if (edits.grain > 0) {
    const grain = getGrainCanvas();
    const pat = ctx.createPattern(grain, 'repeat');
    if (pat) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.24, (edits.grain / 100) * 0.22);
      ctx.globalCompositeOperation = 'overlay';
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.restore();
    }
  }

  // Optional caption overlay
  const text = edits.caption.trim();
  if (text) {
    const padX = Math.max(18, Math.round(targetWidth * 0.055));
    const padY = Math.max(18, Math.round(targetHeight * 0.06));
    const fontSize = Math.max(14, Math.round(Math.min(targetWidth, targetHeight) * 0.048));

    // Measured contrast scrim
    if (edits.captionPosition === 'top-left') {
      const s = ctx.createLinearGradient(0, 0, 0, targetHeight * 0.35);
      s.addColorStop(0, 'rgba(8, 8, 10, 0.72)');
      s.addColorStop(1, 'rgba(8, 8, 10, 0)');
      ctx.fillStyle = s;
      ctx.fillRect(0, 0, targetWidth, targetHeight * 0.35);
    } else {
      const s = ctx.createLinearGradient(0, targetHeight * 0.65, 0, targetHeight);
      s.addColorStop(0, 'rgba(8, 8, 10, 0)');
      s.addColorStop(1, 'rgba(8, 8, 10, 0.74)');
      ctx.fillStyle = s;
      ctx.fillRect(0, targetHeight * 0.65, targetWidth, targetHeight * 0.35);
    }

    ctx.save();
    ctx.font = `600 ${fontSize}px "Bricolage Grotesque", system-ui, sans-serif`;
    ctx.fillStyle = '#fafaf9';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;

    if (edits.captionPosition === 'top-left') {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(text, padX, padY, targetWidth - padX * 2);
    } else if (edits.captionPosition === 'bottom-center') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(text, targetWidth / 2, targetHeight - padY, targetWidth - padX * 2);
    } else {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(text, padX, targetHeight - padY, targetWidth - padX * 2);
    }
    ctx.restore();
  }

  ctx.restore();
}

export function exportPhotoBlob(
  img: HTMLImageElement,
  edits: PhotoEdits,
  format: ExportFormat,
  quality: number
): Promise<{ blob: Blob; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const { width, height } = getOutputDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      edits
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Could not initialize canvas for export.'));
      return;
    }

    renderPhotoToCanvas(ctx, img, edits, width, height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to generate image file.'));
          return;
        }
        resolve({ blob, width, height });
      },
      format,
      format === 'image/png' ? undefined : Math.max(0.1, Math.min(1, quality))
    );
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
