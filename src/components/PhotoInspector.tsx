import {
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import React from 'react';
import { buildCssFilterString } from '../lib/photoRenderer';
import {
  CROP_RATIOS,
  CaptionPosition,
  DEFAULT_EDITS,
  PHOTO_PRESETS,
  PhotoEdits,
  PhotoTab,
} from '../types/photo';

interface PhotoInspectorProps {
  activeTab: PhotoTab;
  onTabChange: (tab: PhotoTab) => void;
  activePhotoUrl: string;
  edits: PhotoEdits;
  onLiveChange: (patch: Partial<PhotoEdits>) => void;
  onCommitChange: (patch: Partial<PhotoEdits>) => void;
  onApplyPreset: (presetId: string) => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  resetValue?: number;
  onLive: (val: number) => void;
  onCommit: (val: number) => void;
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '',
  resetValue = 0,
  onLive,
  onCommit,
}: SliderRowProps) {
  const formatted = value > 0 && min < 0 ? `+${value}${suffix}` : `${value}${suffix}`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs">
        <button
          type="button"
          onClick={() => onCommit(resetValue)}
          title={`Reset ${label.toLowerCase()}`}
          className="text-[#d4d4d8] hover:text-[#f4f4f5] font-medium cursor-pointer transition-colors"
        >
          {label}
        </button>
        <span
          className={`font-mono tabular-nums ${
            value !== resetValue ? 'text-[#f2b705]' : 'text-[#71717a]'
          }`}
        >
          {formatted}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onLive(parseFloat(e.target.value))}
        onPointerUp={(e) => onCommit(parseFloat((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit(parseFloat((e.target as HTMLInputElement).value))}
        className="studio-slider"
      />
    </div>
  );
}

export function PhotoInspector({
  activeTab,
  onTabChange,
  activePhotoUrl,
  edits,
  onLiveChange,
  onCommitChange,
  onApplyPreset,
}: PhotoInspectorProps) {
  const rotateBy = (delta: number) => {
    const next = (((edits.rotation + delta) % 360) + 360) % 360;
    onCommitChange({ rotation: next as 0 | 90 | 180 | 270 });
  };

  return (
    <aside
      id="inspector"
      aria-label="Photo editing controls"
      className="bg-[#121216] border border-[#232329] rounded-xl p-5 flex flex-col gap-5 h-full"
    >
      {/* Segmented tabs */}
      <div
        role="tablist"
        aria-label="Editing sections"
        className="grid grid-cols-3 gap-1 p-1 bg-[#0b0b0d] border border-[#232329] rounded-lg"
      >
        {(
          [
            { id: 'adjust', label: 'Adjust' },
            { id: 'presets', label: 'Presets' },
            { id: 'crop', label: 'Crop' },
          ] as Array<{ id: PhotoTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={`h-9 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#222228] text-[#f4f4f5]'
                  : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Adjust Tab */}
      {activeTab === 'adjust' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-3.5 pb-4 border-b border-[#232329]">
            <h2 className="text-xs font-semibold text-[#a1a1aa]">Light</h2>
            <SliderRow
              id="adj-brightness"
              label="Brightness"
              value={edits.brightness}
              min={-80}
              max={80}
              onLive={(v) => onLiveChange({ brightness: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ brightness: v, presetId: 'custom' })}
            />
            <SliderRow
              id="adj-contrast"
              label="Contrast"
              value={edits.contrast}
              min={-80}
              max={80}
              onLive={(v) => onLiveChange({ contrast: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ contrast: v, presetId: 'custom' })}
            />
            <SliderRow
              id="adj-fade"
              label="Fade"
              value={edits.fade}
              min={0}
              max={100}
              onLive={(v) => onLiveChange({ fade: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ fade: v, presetId: 'custom' })}
            />
          </div>

          <div className="flex flex-col gap-3.5 pb-4 border-b border-[#232329]">
            <h2 className="text-xs font-semibold text-[#a1a1aa]">Color</h2>
            <SliderRow
              id="adj-saturation"
              label="Saturation"
              value={edits.saturation}
              min={-100}
              max={100}
              onLive={(v) => onLiveChange({ saturation: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ saturation: v, presetId: 'custom' })}
            />
            <SliderRow
              id="adj-warmth"
              label="Warmth"
              value={edits.warmth}
              min={-100}
              max={100}
              onLive={(v) => onLiveChange({ warmth: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ warmth: v, presetId: 'custom' })}
            />
          </div>

          <div className="flex flex-col gap-3.5">
            <h2 className="text-xs font-semibold text-[#a1a1aa]">Finish</h2>
            <SliderRow
              id="adj-vignette"
              label="Vignette"
              value={edits.vignette}
              min={0}
              max={100}
              onLive={(v) => onLiveChange({ vignette: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ vignette: v, presetId: 'custom' })}
            />
            <SliderRow
              id="adj-grain"
              label="Grain"
              value={edits.grain}
              min={0}
              max={100}
              onLive={(v) => onLiveChange({ grain: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ grain: v, presetId: 'custom' })}
            />
            <SliderRow
              id="adj-blur"
              label="Blur"
              value={edits.blur}
              min={0}
              max={16}
              step={0.5}
              suffix="px"
              onLive={(v) => onLiveChange({ blur: v, presetId: 'custom' })}
              onCommit={(v) => onCommitChange({ blur: v, presetId: 'custom' })}
            />
          </div>
        </div>
      )}

      {/* Presets Tab */}
      {activeTab === 'presets' && (
        <div className="grid grid-cols-2 gap-3">
          {PHOTO_PRESETS.map((preset) => {
            const merged: PhotoEdits = { ...DEFAULT_EDITS, ...preset.patch };
            const filter = buildCssFilterString(merged);
            const active = edits.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset.id)}
                className={`group flex flex-col gap-1.5 text-left cursor-pointer focus-visible:outline-none`}
              >
                <div
                  className={`relative aspect-[4/3] w-full rounded-lg overflow-hidden border transition-all bg-[#1a1a20] ${
                    active
                      ? 'border-[#f2b705] ring-1 ring-[#f2b705]'
                      : 'border-[#2b2b33] group-hover:border-[#52525b]'
                  }`}
                >
                  <img
                    src={activePhotoUrl}
                    alt={`${preset.label} preset preview`}
                    referrerPolicy="no-referrer"
                    style={{ filter }}
                    className="w-full h-full object-cover"
                  />
                  {merged.warmth !== 0 && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        backgroundColor:
                          merged.warmth > 0
                            ? `rgba(255, 168, 72, ${Math.abs(merged.warmth) / 340})`
                            : `rgba(88, 166, 255, ${Math.abs(merged.warmth) / 340})`,
                        mixBlendMode: 'soft-light',
                      }}
                    />
                  )}
                </div>
                <span
                  className={`text-xs font-medium ${
                    active ? 'text-[#f2b705]' : 'text-[#d4d4d8] group-hover:text-[#f4f4f5]'
                  }`}
                >
                  {preset.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Crop & Transform Tab */}
      {activeTab === 'crop' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2.5 pb-4 border-b border-[#232329]">
            <h2 className="text-xs font-semibold text-[#a1a1aa]">Aspect ratio</h2>
            <div className="grid grid-cols-3 gap-1.5">
              {CROP_RATIOS.map((r) => {
                const active = edits.cropRatio === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onCommitChange({ cropRatio: r.id })}
                    className={`h-10 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                        : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pb-4 border-b border-[#232329]">
            <h2 className="text-xs font-semibold text-[#a1a1aa]">Orientation</h2>
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => rotateBy(-90)}
                title="Rotate left"
                aria-label="Rotate 90 degrees left"
                className="inline-flex items-center justify-center h-10 rounded-lg bg-[#0b0b0d] hover:bg-[#1e1e24] border border-[#2b2b33] text-[#d4d4d8] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => rotateBy(90)}
                title="Rotate right"
                aria-label="Rotate 90 degrees right"
                className="inline-flex items-center justify-center h-10 rounded-lg bg-[#0b0b0d] hover:bg-[#1e1e24] border border-[#2b2b33] text-[#d4d4d8] transition-colors cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onCommitChange({ flipX: !edits.flipX })}
                aria-pressed={edits.flipX}
                title="Flip horizontally"
                aria-label="Flip horizontally"
                className={`inline-flex items-center justify-center h-10 rounded-lg border transition-colors cursor-pointer ${
                  edits.flipX
                    ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                    : 'bg-[#0b0b0d] hover:bg-[#1e1e24] border-[#2b2b33] text-[#d4d4d8]'
                }`}
              >
                <FlipHorizontal2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onCommitChange({ flipY: !edits.flipY })}
                aria-pressed={edits.flipY}
                title="Flip vertically"
                aria-label="Flip vertically"
                className={`inline-flex items-center justify-center h-10 rounded-lg border transition-colors cursor-pointer ${
                  edits.flipY
                    ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                    : 'bg-[#0b0b0d] hover:bg-[#1e1e24] border-[#2b2b33] text-[#d4d4d8]'
                }`}
              >
                <FlipVertical2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3.5 pb-4 border-b border-[#232329]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#a1a1aa]">Reframe</span>
              {(edits.zoom > 1 || edits.panX !== 0 || edits.panY !== 0) && (
                <button
                  type="button"
                  onClick={() => onCommitChange({ zoom: 1, panX: 0, panY: 0 })}
                  className="text-[#f2b705] hover:text-[#f8d35e] cursor-pointer"
                >
                  Center
                </button>
              )}
            </div>
            <SliderRow
              id="crop-zoom"
              label="Zoom"
              value={Math.round(edits.zoom * 100)}
              min={100}
              max={200}
              suffix="%"
              resetValue={100}
              onLive={(v) => onLiveChange({ zoom: v / 100 })}
              onCommit={(v) => onCommitChange({ zoom: v / 100 })}
            />
            {edits.zoom > 1 && (
              <>
                <SliderRow
                  id="crop-panx"
                  label="Horizontal"
                  value={Math.round(edits.panX * 100)}
                  min={-100}
                  max={100}
                  onLive={(v) => onLiveChange({ panX: v / 100 })}
                  onCommit={(v) => onCommitChange({ panX: v / 100 })}
                />
                <SliderRow
                  id="crop-pany"
                  label="Vertical"
                  value={Math.round(edits.panY * 100)}
                  min={-100}
                  max={100}
                  onLive={(v) => onLiveChange({ panY: v / 100 })}
                  onCommit={(v) => onCommitChange({ panY: v / 100 })}
                />
              </>
            )}
          </div>

          <div className="flex flex-col gap-2.5">
            <label htmlFor="photo-caption" className="text-xs font-semibold text-[#a1a1aa]">
              Text overlay
            </label>
            <input
              id="photo-caption"
              type="text"
              maxLength={60}
              value={edits.caption}
              onChange={(e) => onLiveChange({ caption: e.target.value })}
              onBlur={(e) => onCommitChange({ caption: e.target.value })}
              placeholder="Optional caption or watermark"
              className="h-10 px-3 rounded-lg bg-[#0b0b0d] border border-[#2b2b33] text-sm text-[#f4f4f5] placeholder:text-[#63636e] focus:border-[#f2b705] focus:outline-none transition-colors"
            />
            {edits.caption.trim() && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {(
                  [
                    { id: 'bottom-left', label: 'Bottom L' },
                    { id: 'bottom-center', label: 'Bottom C' },
                    { id: 'top-left', label: 'Top L' },
                  ] as Array<{ id: CaptionPosition; label: string }>
                ).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => onCommitChange({ captionPosition: pos.id })}
                    className={`h-9 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      edits.captionPosition === pos.id
                        ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                        : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
