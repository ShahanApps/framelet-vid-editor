export type VideoAspectRatio = '16:9' | '9:16';
export type VideoMotionStyle = 'zoom' | 'pan' | 'static';
export type VideoTransitionStyle = 'crossfade' | 'cut';
export type VideoColorLook = 'natural' | 'warm' | 'cool' | 'noir';
export type VideoTextAlign = 'bottom-left' | 'center' | 'top-left';
export type VideoInspectorTab = 'clip' | 'text' | 'style';

export type ClipKind = 'video' | 'image' | 'solid';

export interface VideoClip {
  id: string;
  kind: ClipKind;
  name: string;
  src?: string; // blob URL for uploaded video, or image URL / data URL
  thumbnailUrl?: string;
  solidColor: string;
  sourceDuration: number; // full natural duration for video (or max span)
  trimStart: number; // seconds into source
  trimEnd: number; // seconds into source (<= sourceDuration)
  speed: number; // 0.5 | 1 | 1.5 | 2
  volume: number; // 0..1 (for video clips)
  muted: boolean;
  title: string;
  caption: string;
  textAlign: VideoTextAlign;
  scrim: boolean;
}

export interface VideoProjectSettings {
  aspectRatio: VideoAspectRatio;
  motion: VideoMotionStyle;
  transition: VideoTransitionStyle;
  look: VideoColorLook;
  brightness: number; // -50..50
  contrast: number; // -50..50
  saturation: number; // -100..100
  filmGrain: boolean;
  ambientAudio: boolean;
  musicUrl: string | null;
  musicName: string | null;
  musicVolume: number; // 0..1
  loop: boolean;
}

export interface ClipTimelineRange {
  clipId: string;
  index: number;
  start: number;
  end: number;
  effectiveDuration: number;
}

export const VIDEO_PRESET_PHOTOS = [
  {
    id: 'coast',
    label: 'Morning Coast',
    url: '/src/assets/images/scene_morning_coast_1798291536375.jpg',
  },
  {
    id: 'rain',
    label: 'Rainy Street',
    url: '/src/assets/images/scene_city_rain_1798291536144.jpg',
  },
  {
    id: 'studio',
    label: 'Afternoon Desk',
    url: '/src/assets/images/scene_studio_light_1798291535730.jpg',
  },
];

export const VIDEO_SOLID_SWATCHES = [
  { label: 'Obsidian', hex: '#141518' },
  { label: 'Slate Blue', hex: '#1E293B' },
  { label: 'Deep Pine', hex: '#192A24' },
  { label: 'Espresso', hex: '#261C18' },
  { label: 'Charcoal', hex: '#242321' },
];

export const DEFAULT_VIDEO_CLIPS: VideoClip[] = [
  {
    id: 'clip-1',
    kind: 'image',
    name: 'Morning Coast',
    src: VIDEO_PRESET_PHOTOS[0].url,
    thumbnailUrl: VIDEO_PRESET_PHOTOS[0].url,
    solidColor: '#1E293B',
    sourceDuration: 4,
    trimStart: 0,
    trimEnd: 4,
    speed: 1,
    volume: 1,
    muted: false,
    title: 'Quiet Hours',
    caption: 'First light along the northern cliff.',
    textAlign: 'bottom-left',
    scrim: true,
  },
  {
    id: 'clip-2',
    kind: 'image',
    name: 'Rainy Street',
    src: VIDEO_PRESET_PHOTOS[1].url,
    thumbnailUrl: VIDEO_PRESET_PHOTOS[1].url,
    solidColor: '#141518',
    sourceDuration: 4,
    trimStart: 0,
    trimEnd: 4,
    speed: 1,
    volume: 1,
    muted: false,
    title: 'Between Rain',
    caption: 'Warm glass overlooking a slow street.',
    textAlign: 'bottom-left',
    scrim: true,
  },
  {
    id: 'clip-3',
    kind: 'image',
    name: 'Afternoon Desk',
    src: VIDEO_PRESET_PHOTOS[2].url,
    thumbnailUrl: VIDEO_PRESET_PHOTOS[2].url,
    solidColor: '#242321',
    sourceDuration: 4,
    trimStart: 0,
    trimEnd: 4,
    speed: 1,
    volume: 1,
    muted: false,
    title: 'Begin Again',
    caption: 'Long shadows across a clean page.',
    textAlign: 'center',
    scrim: true,
  },
];

export const DEFAULT_VIDEO_SETTINGS: VideoProjectSettings = {
  aspectRatio: '16:9',
  motion: 'zoom',
  transition: 'crossfade',
  look: 'natural',
  brightness: 0,
  contrast: 0,
  saturation: 0,
  filmGrain: true,
  ambientAudio: false,
  musicUrl: null,
  musicName: null,
  musicVolume: 0.65,
  loop: true,
};

export const STORAGE_VIDEO_KEY = 'framelet_video_project_v1';

export function getVideoDimensions(aspectRatio: VideoAspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === '9:16'
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

export function getEffectiveDuration(clip: VideoClip): number {
  const span = Math.max(0.25, clip.trimEnd - clip.trimStart);
  const speed = Math.max(0.25, clip.speed || 1);
  return span / speed;
}

export function getClipTimelineRanges(clips: VideoClip[]): ClipTimelineRange[] {
  const ranges: ClipTimelineRange[] = [];
  let cursor = 0;
  clips.forEach((clip, index) => {
    const effectiveDuration = getEffectiveDuration(clip);
    ranges.push({
      clipId: clip.id,
      index,
      start: cursor,
      end: cursor + effectiveDuration,
      effectiveDuration,
    });
    cursor += effectiveDuration;
  });
  return ranges;
}

export function getTotalVideoDuration(clips: VideoClip[]): number {
  return clips.reduce((sum, c) => sum + getEffectiveDuration(c), 0);
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
