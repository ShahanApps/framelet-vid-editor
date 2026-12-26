export type CropRatioId = 'original' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';
export type PhotoTab = 'adjust' | 'presets' | 'crop';
export type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp';
export type CaptionPosition = 'bottom-left' | 'bottom-center' | 'top-left';

export interface PhotoEdits {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  warmth: number; // -100..100 (cool..warm)
  fade: number; // 0..100
  vignette: number; // 0..100
  grain: number; // 0..100
  blur: number; // 0..20
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
  cropRatio: CropRatioId;
  zoom: number; // 1..2
  panX: number; // -1..1
  panY: number; // -1..1
  presetId: string;
  caption: string;
  captionPosition: CaptionPosition;
}

export interface PhotoItem {
  id: string;
  name: string;
  url: string;
  isUpload?: boolean;
}

export interface PhotoPreset {
  id: string;
  label: string;
  patch: Partial<PhotoEdits>;
}

export const DEFAULT_EDITS: PhotoEdits = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  blur: 0,
  rotation: 0,
  flipX: false,
  flipY: false,
  cropRatio: 'original',
  zoom: 1,
  panX: 0,
  panY: 0,
  presetId: 'original',
  caption: '',
  captionPosition: 'bottom-left',
};

export const SAMPLE_PHOTOS: PhotoItem[] = [
  {
    id: 'coast',
    name: 'Morning Coast',
    url: '/src/assets/images/scene_morning_coast_1798291536375.jpg',
  },
  {
    id: 'rain',
    name: 'Rainy Street',
    url: '/src/assets/images/scene_city_rain_1798291536144.jpg',
  },
  {
    id: 'studio',
    name: 'Afternoon Desk',
    url: '/src/assets/images/scene_studio_light_1798291535730.jpg',
  },
];

export const CROP_RATIOS: Array<{ id: CropRatioId; label: string; ratio: number | null }> = [
  { id: 'original', label: 'Original', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export const PHOTO_PRESETS: PhotoPreset[] = [
  {
    id: 'original',
    label: 'Original',
    patch: { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0, grain: 0 },
  },
  {
    id: 'golden',
    label: 'Golden',
    patch: { brightness: 6, contrast: 12, saturation: 18, warmth: 36, fade: 6, vignette: 18, grain: 10 },
  },
  {
    id: 'warm-film',
    label: 'Warm Film',
    patch: { brightness: 2, contrast: 8, saturation: -8, warmth: 26, fade: 22, vignette: 24, grain: 28 },
  },
  {
    id: 'crisp',
    label: 'Crisp',
    patch: { brightness: 4, contrast: 26, saturation: 12, warmth: -4, fade: 0, vignette: 10, grain: 0 },
  },
  {
    id: 'cool-dusk',
    label: 'Cool Dusk',
    patch: { brightness: -6, contrast: 18, saturation: -14, warmth: -38, fade: 10, vignette: 32, grain: 14 },
  },
  {
    id: 'fade',
    label: 'Soft Fade',
    patch: { brightness: 8, contrast: -14, saturation: -24, warmth: 8, fade: 34, vignette: 12, grain: 16 },
  },
  {
    id: 'noir',
    label: 'Noir',
    patch: { brightness: -4, contrast: 38, saturation: -100, warmth: 0, fade: 0, vignette: 42, grain: 22 },
  },
  {
    id: 'silver',
    label: 'Silver',
    patch: { brightness: 10, contrast: 10, saturation: -100, warmth: 0, fade: 22, vignette: 16, grain: 32 },
  },
];

export const STORAGE_EDITS_KEY = 'framelet_photo_edits_v1';

export function editsAreDefault(edits: PhotoEdits): boolean {
  return (
    edits.brightness === 0 &&
    edits.contrast === 0 &&
    edits.saturation === 0 &&
    edits.warmth === 0 &&
    edits.fade === 0 &&
    edits.vignette === 0 &&
    edits.grain === 0 &&
    edits.blur === 0 &&
    edits.rotation === 0 &&
    !edits.flipX &&
    !edits.flipY &&
    edits.cropRatio === 'original' &&
    edits.zoom === 1 &&
    edits.panX === 0 &&
    edits.panY === 0 &&
    !edits.caption.trim()
  );
}
