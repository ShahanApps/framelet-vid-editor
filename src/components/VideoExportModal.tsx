import { Download, X } from 'lucide-react';
import React from 'react';
import { VideoExportResult, formatVideoFileSize } from '../lib/videoExporter';
import { formatTimecode } from '../types/video';

interface VideoExportModalProps {
  open: boolean;
  status: 'recording' | 'done' | 'error';
  progress: number;
  currentSec: number;
  totalSec: number;
  errorMessage: string | null;
  result: VideoExportResult | null;
  onCancel: () => void;
  onClose: () => void;
  onDownload: () => void;
}

export function VideoExportModal({
  open,
  status,
  progress,
  currentSec,
  totalSec,
  errorMessage,
  result,
  onCancel,
  onClose,
  onDownload,
}: VideoExportModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-video-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#141418] border border-[#2a2a32] p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="export-video-title"
              className="text-lg font-semibold text-[#f4f4f5] font-[family-name:var(--font-display)]"
            >
              {status === 'recording' && 'Exporting video'}
              {status === 'done' && 'Your video is ready'}
              {status === 'error' && 'Export failed'}
            </h2>
            <p className="text-sm text-[#a1a1aa] mt-1">
              {status === 'recording' &&
                'Rendering frames locally in your browser. Keep this tab open until finished.'}
              {status === 'done' && 'Preview the rendered video below, then download it.'}
              {status === 'error' && (errorMessage || 'Something went wrong while exporting.')}
            </p>
          </div>
          {status !== 'recording' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export dialog"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#222228] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {status === 'recording' && (
          <div className="flex flex-col gap-3">
            <div className="w-full h-2 rounded-full bg-[#232329] overflow-hidden">
              <div
                className="h-full bg-[#f2b705] rounded-full transition-[width] duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#a1a1aa]">
              <span>{Math.round(progress)}%</span>
              <span>
                {formatTimecode(currentSec)} / {formatTimecode(totalSec)}
              </span>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="h-10 px-4 rounded-lg bg-[#222228] hover:bg-[#2c2c34] text-sm font-medium text-[#f4f4f5] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {status === 'done' && result && (
          <div className="flex flex-col gap-4">
            <div className="w-full rounded-xl overflow-hidden bg-[#0b0b0d] border border-[#232329] max-h-[280px] flex items-center justify-center">
              <video
                src={result.url}
                controls
                playsInline
                className="w-full max-h-[280px] object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#a1a1aa] font-mono tabular-nums uppercase">
                {result.extension}
                <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
                {formatVideoFileSize(result.sizeBytes)}
                <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
                {formatTimecode(totalSec)}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-lg bg-[#222228] hover:bg-[#2c2c34] text-sm font-medium text-[#f4f4f5] transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={onDownload}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#f2b705] hover:bg-[#e5ad04] text-[#0b0b0d] text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg bg-[#222228] hover:bg-[#2c2c34] text-sm font-medium text-[#f4f4f5] transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
