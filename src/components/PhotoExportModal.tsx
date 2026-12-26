import { Download, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { exportPhotoBlob, formatBytes } from '../lib/photoRenderer';
import { ExportFormat, PhotoEdits } from '../types/photo';

interface PhotoExportModalProps {
  open: boolean;
  image: HTMLImageElement | null;
  photoName: string;
  edits: PhotoEdits;
  onClose: () => void;
}

const FORMAT_OPTIONS: Array<{ id: ExportFormat; label: string; ext: string }> = [
  { id: 'image/jpeg', label: 'JPEG', ext: 'jpg' },
  { id: 'image/png', label: 'PNG', ext: 'png' },
  { id: 'image/webp', label: 'WebP', ext: 'webp' },
];

export function PhotoExportModal({
  open,
  image,
  photoName,
  edits,
  onClose,
}: PhotoExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('image/jpeg');
  const [quality, setQuality] = useState(92);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sizeBytes, setSizeBytes] = useState<number>(0);
  const [dims, setDims] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [blobRef, setBlobRef] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (!open || !image) return;
    let cancelled = false;
    setRendering(true);

    void exportPhotoBlob(image, edits, format, quality / 100)
      .then((res) => {
        if (cancelled) return;
        const url = URL.createObjectURL(res.blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setBlobRef(res.blob);
        setSizeBytes(res.blob.size);
        setDims({ width: res.width, height: res.height });
        setRendering(false);
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, image, edits, format, quality]);

  useEffect(() => {
    if (!open) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  }, [open]);

  if (!open) return null;

  const selectedExt = FORMAT_OPTIONS.find((f) => f.id === format)?.ext ?? 'jpg';

  const handleDownload = () => {
    if (!blobRef) return;
    const url = URL.createObjectURL(blobRef);
    const slug = photoName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'edited-photo';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.${selectedExt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-photo-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#2a2a32] p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="export-photo-title"
              className="text-lg font-semibold text-[#f4f4f5] font-[family-name:var(--font-display)]"
            >
              Export photo
            </h2>
            <p className="text-xs text-[#a1a1aa] mt-1 font-mono tabular-nums">
              {dims.width > 0 ? `${dims.width} × ${dims.height} px` : 'Calculating…'}
              {sizeBytes > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
                  {rendering ? 'Updating…' : formatBytes(sizeBytes)}
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#222228] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full h-[180px] rounded-xl overflow-hidden bg-[#0b0b0d] border border-[#232329] flex items-center justify-center">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Export preview"
              className="max-w-full max-h-full object-contain"
            />
          ) : (
            <span className="text-xs text-[#71717a]">Preparing preview…</span>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-[#d4d4d8]">Format</span>
          <div className="grid grid-cols-3 gap-1.5">
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`h-10 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  format === opt.id
                    ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                    : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {format !== 'image/png' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="export-quality" className="text-[#d4d4d8] font-medium">
                Quality
              </label>
              <span className="font-mono tabular-nums text-[#f2b705]">{quality}%</span>
            </div>
            <input
              id="export-quality"
              type="range"
              min={50}
              max={100}
              step={2}
              value={quality}
              onChange={(e) => setQuality(parseInt(e.target.value, 10))}
              className="studio-slider"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg bg-[#222228] hover:bg-[#2c2c34] text-sm font-medium text-[#f4f4f5] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!blobRef || rendering}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#f2b705] hover:bg-[#e5ad04] disabled:opacity-50 text-[#0b0b0d] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download .{selectedExt}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
