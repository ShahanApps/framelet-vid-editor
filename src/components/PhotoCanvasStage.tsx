import { Columns2, Film, Redo2, RotateCcw, Undo2, Upload } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getOutputDimensions, renderPhotoToCanvas } from '../lib/photoRenderer';
import { CROP_RATIOS, PhotoEdits, editsAreDefault } from '../types/photo';

interface PhotoCanvasStageProps {
  image: HTMLImageElement | null;
  edits: PhotoEdits;
  canUndo: boolean;
  canRedo: boolean;
  comparing: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onToggleCompare: () => void;
  onFileDrop: (file: File) => void;
  onSendToVideo?: () => void;
}

export function PhotoCanvasStage({
  image,
  edits,
  canUndo,
  canRedo,
  comparing,
  onUndo,
  onRedo,
  onReset,
  onToggleCompare,
  onFileDrop,
  onSendToVideo,
}: PhotoCanvasStageProps) {
  const editedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);

  const [splitPct, setSplitPct] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const dims = image
    ? getOutputDimensions(image.naturalWidth || image.width, image.naturalHeight || image.height, edits)
    : { width: 1280, height: 720 };

  // Cap preview canvas backing resolution for fast 60fps interactive sliders
  const maxPreviewDim = 1400;
  const scale = Math.min(1, maxPreviewDim / Math.max(dims.width, dims.height));
  const previewW = Math.max(1, Math.round(dims.width * scale));
  const previewH = Math.max(1, Math.round(dims.height * scale));

  useEffect(() => {
    const edited = editedCanvasRef.current;
    if (!edited || !image) return;
    if (edited.width !== previewW || edited.height !== previewH) {
      edited.width = previewW;
      edited.height = previewH;
    }
    const ctx = edited.getContext('2d');
    if (ctx) {
      renderPhotoToCanvas(ctx, image, edits, previewW, previewH);
    }
  }, [image, edits, previewW, previewH]);

  useEffect(() => {
    if (!comparing) return;
    const orig = originalCanvasRef.current;
    if (!orig || !image) return;
    if (orig.width !== previewW || orig.height !== previewH) {
      orig.width = previewW;
      orig.height = previewH;
    }
    const ctx = orig.getContext('2d');
    if (ctx) {
      renderPhotoToCanvas(ctx, image, edits, previewW, previewH, { bypassEdits: true });
    }
  }, [comparing, image, edits, previewW, previewH]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(4, Math.min(96, next)));
  };

  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingSplit]);

  const activeCropLabel =
    CROP_RATIOS.find((r) => r.id === edits.cropRatio)?.label ?? 'Original';
  const isClean = editsAreDefault(edits);

  return (
    <section
      id="workspace"
      aria-label="Photo canvas"
      className="flex flex-col min-w-0"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          onFileDrop(file);
        }
      }}
    >
      {/* Darkroom viewport */}
      <div
        className={`relative w-full bg-[#060608] border rounded-xl overflow-hidden flex items-center justify-center p-4 sm:p-6 min-h-[380px] lg:min-h-[540px] transition-colors ${
          isDragOver ? 'border-[#f2b705] bg-[#131109]' : 'border-[#232329]'
        }`}
      >
        {image ? (
          <div
            ref={frameRef}
            className="relative max-w-full max-h-[500px] flex items-center justify-center rounded-md overflow-hidden shadow-2xl shadow-black/70 select-none"
            style={{ aspectRatio: `${dims.width} / ${dims.height}` }}
          >
            <canvas
              ref={editedCanvasRef}
              width={previewW}
              height={previewH}
              className="block max-w-full max-h-[500px] w-auto h-auto"
              role="img"
              aria-label="Edited photo preview"
            />

            {comparing && (
              <>
                <canvas
                  ref={originalCanvasRef}
                  width={previewW}
                  height={previewH}
                  className="absolute inset-0 w-full h-full block pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                  aria-hidden="true"
                />

                {/* Split divider handle */}
                <div
                  className="absolute top-0 bottom-0 w-px bg-[#f4f4f5]/90 shadow-[0_0_8px_rgba(0,0,0,0.65)] cursor-ew-resize"
                  style={{ left: `${splitPct}%` }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setDraggingSplit(true);
                  }}
                >
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Before and after comparison divider"
                    aria-valuemin={4}
                    aria-valuemax={96}
                    aria-valuenow={Math.round(splitPct)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(4, p - 4));
                      if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(96, p + 4));
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-[#f4f4f5] text-[#0b0b0d] shadow-md flex items-center justify-center cursor-ew-resize"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                  </div>
                </div>

                {/* Quiet corner labels */}
                <span className="pointer-events-none absolute bottom-3 left-3 text-[11px] font-medium text-[#f4f4f5] bg-black/65 px-2 py-0.5 rounded">
                  Original
                </span>
                <span className="pointer-events-none absolute bottom-3 right-3 text-[11px] font-medium text-[#f4f4f5] bg-black/65 px-2 py-0.5 rounded">
                  Edited
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="text-sm text-[#a1a1aa]">Loading photograph…</div>
        )}

        {isDragOver && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#0b0b0d]/75 gap-2">
            <Upload className="w-6 h-6 text-[#f2b705]" />
            <span className="text-sm font-medium text-[#f4f4f5]">Drop photo to open</span>
          </div>
        )}
      </div>

      {/* Stage toolbar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl/Cmd + Z)"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#141418] hover:bg-[#1f1f25] disabled:opacity-35 disabled:cursor-not-allowed text-[#d4d4d8] border border-[#232329] transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl/Cmd + Shift + Z)"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#141418] hover:bg-[#1f1f25] disabled:opacity-35 disabled:cursor-not-allowed text-[#d4d4d8] border border-[#232329] transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleCompare}
            aria-pressed={comparing}
            className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ml-1 ${
              comparing
                ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                : 'bg-[#141418] border-[#232329] text-[#d4d4d8] hover:bg-[#1f1f25]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Compare</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={isClean}
            className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-medium text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#19191f] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          {onSendToVideo && (
            <button
              type="button"
              onClick={onSendToVideo}
              disabled={!image}
              title="Add this edited photo as a scene in the video editor"
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-medium text-[#d4d4d8] hover:text-[#f4f4f5] bg-[#141418] hover:bg-[#1f1f25] border border-[#232329] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Film className="w-3.5 h-3.5 text-[#f2b705]" />
              <span>Use in video</span>
            </button>
          )}
        </div>

        {/* Unboxed quiet metadata */}
        <div className="text-xs text-[#a1a1aa] font-mono tabular-nums whitespace-nowrap">
          <span>
            {dims.width} × {dims.height}
          </span>
          <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
          <span className="font-sans">{activeCropLabel}</span>
          {edits.rotation !== 0 && (
            <>
              <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
              <span>{edits.rotation}°</span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
