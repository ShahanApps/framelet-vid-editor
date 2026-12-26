import { ImagePlus, X } from 'lucide-react';
import React, { useState } from 'react';
import { PhotoItem } from '../types/photo';

interface PhotoFilmstripProps {
  photos: PhotoItem[];
  activeId: string;
  editedIds: Record<string, boolean>;
  onSelect: (id: string) => void;
  onOpenPicker: () => void;
  onRemoveUpload: (id: string) => void;
}

export function PhotoFilmstrip({
  photos,
  activeId,
  editedIds,
  onSelect,
  onOpenPicker,
  onRemoveUpload,
}: PhotoFilmstripProps) {
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  return (
    <section
      id="library"
      aria-label="Photo strip"
      className="pt-6 border-t border-[#232329]"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold text-[#f4f4f5] font-[family-name:var(--font-display)]">
            Photos
          </h2>
          <span className="text-xs text-[#a1a1aa] tabular-nums">
            {photos.length} {photos.length === 1 ? 'image' : 'images'}
            <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
            Drop any photo on the canvas to edit
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenPicker}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1c1c21] hover:bg-[#26262d] text-xs font-medium text-[#f4f4f5] border border-[#2b2b33] transition-colors cursor-pointer whitespace-nowrap"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>Open photo</span>
        </button>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2">
        {photos.map((photo) => {
          const active = photo.id === activeId;
          const isEdited = Boolean(editedIds[photo.id]);
          const isBroken = brokenIds[photo.id];
          return (
            <div key={photo.id} className="relative shrink-0 group">
              <button
                type="button"
                onClick={() => onSelect(photo.id)}
                className={`relative w-[160px] h-[96px] rounded-xl overflow-hidden text-left border transition-all cursor-pointer block ${
                  active
                    ? 'border-[#f2b705] ring-1 ring-[#f2b705]/60'
                    : 'border-[#232329] hover:border-[#3f3f46]'
                }`}
              >
                {isBroken ? (
                  <div className="w-full h-full bg-[#191920] flex items-center justify-center px-2 text-xs text-[#a1a1aa] text-center">
                    {photo.name}
                  </div>
                ) : (
                  <img
                    src={photo.url}
                    alt={photo.name}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenIds((prev) => ({ ...prev, [photo.id]: true }))
                    }
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#fafaf9] truncate">
                    {photo.name}
                  </span>
                  {isEdited && (
                    <span className="text-[10px] text-[#f2b705] shrink-0">Edited</span>
                  )}
                </div>
              </button>

              {photo.isUpload && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveUpload(photo.id);
                  }}
                  aria-label={`Remove ${photo.name}`}
                  title="Remove uploaded photo"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 text-[#e4e4e7] hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
