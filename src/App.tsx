import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PhotoCanvasStage } from './components/PhotoCanvasStage';
import { PhotoExportModal } from './components/PhotoExportModal';
import { PhotoFilmstrip } from './components/PhotoFilmstrip';
import { PhotoInspector } from './components/PhotoInspector';
import { VideoEditorWorkspace } from './components/VideoEditorWorkspace';
import { exportPhotoBlob } from './lib/photoRenderer';
import {
  DEFAULT_EDITS,
  PHOTO_PRESETS,
  PhotoEdits,
  PhotoItem,
  PhotoTab,
  SAMPLE_PHOTOS,
  STORAGE_EDITS_KEY,
  editsAreDefault,
} from './types/photo';
import {
  DEFAULT_VIDEO_CLIPS,
  DEFAULT_VIDEO_SETTINGS,
  STORAGE_VIDEO_KEY,
  VideoClip,
  VideoProjectSettings,
} from './types/video';

type WorkspaceMode = 'photo' | 'video';

interface HistoryEntry {
  past: PhotoEdits[];
  future: PhotoEdits[];
}

function loadSavedEdits(): Record<string, PhotoEdits> {
  try {
    const raw = localStorage.getItem(STORAGE_EDITS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<PhotoEdits>>;
    const out: Record<string, PhotoEdits> = {};
    for (const key of Object.keys(parsed)) {
      out[key] = { ...DEFAULT_EDITS, ...parsed[key] };
    }
    return out;
  } catch {
    return {};
  }
}

function loadSavedVideo(): { clips: VideoClip[]; settings: VideoProjectSettings } {
  try {
    const raw = localStorage.getItem(STORAGE_VIDEO_KEY);
    if (!raw) return { clips: DEFAULT_VIDEO_CLIPS, settings: DEFAULT_VIDEO_SETTINGS };
    const parsed = JSON.parse(raw) as {
      clips?: VideoClip[];
      settings?: Partial<VideoProjectSettings>;
    };
    if (Array.isArray(parsed.clips) && parsed.clips.length > 0 && parsed.settings) {
      // Drop blob URLs from previous sessions since they expire across reloads
      const usableClips = parsed.clips.filter(
        (c) => !c.src || !c.src.startsWith('blob:')
      );
      return {
        clips: usableClips.length > 0 ? usableClips : DEFAULT_VIDEO_CLIPS,
        settings: {
          ...DEFAULT_VIDEO_SETTINGS,
          ...parsed.settings,
          musicUrl: null,
          musicName: null,
        },
      };
    }
  } catch {
    // ignore
  }
  return { clips: DEFAULT_VIDEO_CLIPS, settings: DEFAULT_VIDEO_SETTINGS };
}

export default function App() {
  const initialVideo = useMemo(() => loadSavedVideo(), []);
  const [mode, setMode] = useState<WorkspaceMode>('photo');

  // Photo editor state
  const [photos, setPhotos] = useState<PhotoItem[]>(SAMPLE_PHOTOS);
  const [activePhotoId, setActivePhotoId] = useState<string>(SAMPLE_PHOTOS[0].id);
  const [editsById, setEditsById] = useState<Record<string, PhotoEdits>>(() => loadSavedEdits());
  const [historyById, setHistoryById] = useState<Record<string, HistoryEntry>>({});
  const [activeTab, setActiveTab] = useState<PhotoTab>('adjust');
  const [comparing, setComparing] = useState(false);
  const [photoExportOpen, setPhotoExportOpen] = useState(false);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);

  // Video editor state
  const [videoClips, setVideoClips] = useState<VideoClip[]>(initialVideo.clips);
  const [videoSettings, setVideoSettings] = useState<VideoProjectSettings>(initialVideo.settings);
  const [videoExportSignal, setVideoExportSignal] = useState(0);
  const [videoOpenMediaSignal, setVideoOpenMediaSignal] = useState(0);
  const [videoTimelineSignal, setVideoTimelineSignal] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedUrlsRef = useRef<Set<string>>(new Set());

  const activePhoto = useMemo(
    () => photos.find((p) => p.id === activePhotoId) ?? photos[0],
    [photos, activePhotoId]
  );

  const currentEdits = editsById[activePhoto.id] ?? DEFAULT_EDITS;
  const currentHistory = historyById[activePhoto.id] ?? { past: [], future: [] };

  const lastCommittedRef = useRef<PhotoEdits>(currentEdits);
  useEffect(() => {
    lastCommittedRef.current = editsById[activePhoto.id] ?? DEFAULT_EDITS;
  }, [activePhoto.id]);

  // Persist photo edits for built-in sample images
  useEffect(() => {
    try {
      const sampleIds = new Set(SAMPLE_PHOTOS.map((p) => p.id));
      const subset: Record<string, PhotoEdits> = {};
      for (const [id, value] of Object.entries(editsById)) {
        if (sampleIds.has(id)) subset[id] = value;
      }
      localStorage.setItem(STORAGE_EDITS_KEY, JSON.stringify(subset));
    } catch {
      // ignore
    }
  }, [editsById]);

  // Persist video project metadata (excluding transient blob URLs)
  useEffect(() => {
    try {
      const saveableClips = videoClips.filter(
        (c) => !c.src || !c.src.startsWith('blob:')
      );
      localStorage.setItem(
        STORAGE_VIDEO_KEY,
        JSON.stringify({
          clips: saveableClips,
          settings: { ...videoSettings, musicUrl: null, musicName: null },
        })
      );
    } catch {
      // ignore
    }
  }, [videoClips, videoSettings]);

  // Load active photo into HTMLImageElement
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) setLoadedImage(img);
    };
    img.onerror = () => {
      if (!cancelled) setLoadedImage(null);
    };
    img.src = activePhoto.url;
    return () => {
      cancelled = true;
    };
  }, [activePhoto.url]);

  useEffect(() => {
    return () => {
      uploadedUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const handleLiveChange = useCallback(
    (patch: Partial<PhotoEdits>) => {
      setEditsById((prev) => ({
        ...prev,
        [activePhoto.id]: {
          ...(prev[activePhoto.id] ?? DEFAULT_EDITS),
          ...patch,
        },
      }));
    },
    [activePhoto.id]
  );

  const handleCommitChange = useCallback(
    (patch: Partial<PhotoEdits>) => {
      const snapshotBefore = lastCommittedRef.current;
      setEditsById((prev) => {
        const current = prev[activePhoto.id] ?? DEFAULT_EDITS;
        const next = { ...current, ...patch };
        lastCommittedRef.current = next;
        return { ...prev, [activePhoto.id]: next };
      });
      setHistoryById((prev) => {
        const entry = prev[activePhoto.id] ?? { past: [], future: [] };
        const past = [...entry.past, snapshotBefore].slice(-30);
        return { ...prev, [activePhoto.id]: { past, future: [] } };
      });
    },
    [activePhoto.id]
  );

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      const preset = PHOTO_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      handleCommitChange({ ...preset.patch, presetId: preset.id });
    },
    [handleCommitChange]
  );

  const handleUndo = useCallback(() => {
    const entry = historyById[activePhoto.id];
    if (!entry || entry.past.length === 0) return;
    const previous = entry.past[entry.past.length - 1];
    const current = editsById[activePhoto.id] ?? DEFAULT_EDITS;
    lastCommittedRef.current = previous;

    setEditsById((prev) => ({ ...prev, [activePhoto.id]: previous }));
    setHistoryById((prev) => ({
      ...prev,
      [activePhoto.id]: {
        past: entry.past.slice(0, -1),
        future: [current, ...entry.future].slice(0, 30),
      },
    }));
  }, [activePhoto.id, editsById, historyById]);

  const handleRedo = useCallback(() => {
    const entry = historyById[activePhoto.id];
    if (!entry || entry.future.length === 0) return;
    const next = entry.future[0];
    const current = editsById[activePhoto.id] ?? DEFAULT_EDITS;
    lastCommittedRef.current = next;

    setEditsById((prev) => ({ ...prev, [activePhoto.id]: next }));
    setHistoryById((prev) => ({
      ...prev,
      [activePhoto.id]: {
        past: [...entry.past, current].slice(-30),
        future: entry.future.slice(1),
      },
    }));
  }, [activePhoto.id, editsById, historyById]);

  const handleResetPhoto = useCallback(() => {
    const current = editsById[activePhoto.id] ?? DEFAULT_EDITS;
    if (editsAreDefault(current)) return;
    handleCommitChange({ ...DEFAULT_EDITS });
    setComparing(false);
  }, [activePhoto.id, editsById, handleCommitChange]);

  const addFileAsPhoto = useCallback((file: File) => {
    if (!file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    uploadedUrlsRef.current.add(url);
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded photo';
    const id = `upload-${Date.now()}`;
    const item: PhotoItem = { id, name: baseName, url, isUpload: true };
    setPhotos((prev) => [item, ...prev]);
    setActivePhotoId(id);
    setComparing(false);
    setActiveTab('adjust');
  }, []);

  const handleRemoveUpload = useCallback(
    (id: string) => {
      setPhotos((prev) => {
        const target = prev.find((p) => p.id === id);
        if (target?.isUpload) {
          URL.revokeObjectURL(target.url);
          uploadedUrlsRef.current.delete(target.url);
        }
        const next = prev.filter((p) => p.id !== id);
        if (activePhotoId === id && next.length > 0) {
          setActivePhotoId(next[0].id);
        }
        return next;
      });
    },
    [activePhotoId]
  );

  const handleSendPhotoToVideo = useCallback(async () => {
    if (!loadedImage) return;
    try {
      const { blob } = await exportPhotoBlob(loadedImage, currentEdits, 'image/jpeg', 0.9);
      const url = URL.createObjectURL(blob);
      uploadedUrlsRef.current.add(url);
      const clip: VideoClip = {
        id: `from-photo-${Date.now()}`,
        kind: 'image',
        name: activePhoto.name,
        src: url,
        thumbnailUrl: url,
        solidColor: '#141518',
        sourceDuration: 4,
        trimStart: 0,
        trimEnd: 4,
        speed: 1,
        volume: 1,
        muted: false,
        title: currentEdits.caption || activePhoto.name,
        caption: '',
        textAlign: 'bottom-left',
        scrim: true,
      };
      setVideoClips((prev) => [...prev, clip]);
      setMode('video');
    } catch {
      // ignore render error
    }
  }, [loadedImage, currentEdits, activePhoto.name]);

  const editedIds = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const p of photos) {
      const e = editsById[p.id];
      map[p.id] = e ? !editsAreDefault(e) : false;
    }
    return map;
  }, [photos, editsById]);

  // Keyboard shortcuts for Photo mode
  useEffect(() => {
    if (mode !== 'photo') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (e.key === 'Escape' && photoExportOpen) {
        setPhotoExportOpen(false);
        return;
      }
      if (typing || photoExportOpen) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (mod && e.key.toLowerCase() === 'z' && e.shiftKey) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === '\\') {
        e.preventDefault();
        setComparing((c) => !c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, photoExportOpen, handleUndo, handleRedo]);

  const handleHeaderExport = () => {
    if (mode === 'photo') {
      setPhotoExportOpen(true);
    } else {
      setVideoExportSignal((s) => s + 1);
    }
  };

  const handleHeaderOpenMedia = () => {
    if (mode === 'photo') {
      fileInputRef.current?.click();
    } else {
      setVideoOpenMediaSignal((s) => s + 1);
    }
  };

  const jumpToLibrary = () => {
    if (mode === 'photo') {
      document.getElementById('library')?.scrollIntoView({ behavior: 'smooth' });
    } else {
      setVideoTimelineSignal((s) => s + 1);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0b0d] text-[#f4f4f5]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) addFileAsPhoto(file);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Exact 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-16 px-5 sm:px-8 border-b border-[#1f1f24] bg-[#0b0b0d]/92 backdrop-blur-md flex items-center justify-between gap-8">
        <a
          href="#top"
          className="text-xl font-bold tracking-tight text-[#f4f4f5] font-[family-name:var(--font-display)] whitespace-nowrap shrink-0"
        >
          Framelet
        </a>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#a1a1aa]"
        >
          <button
            type="button"
            onClick={() => setMode('photo')}
            className={`hover:text-[#f4f4f5] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'photo' ? 'text-[#f4f4f5]' : ''
            }`}
          >
            Photos
          </button>
          <button
            type="button"
            onClick={() => setMode('video')}
            className={`hover:text-[#f4f4f5] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'video' ? 'text-[#f4f4f5]' : ''
            }`}
          >
            Videos
          </button>
          <button
            type="button"
            onClick={jumpToLibrary}
            className="hover:text-[#f4f4f5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {mode === 'photo' ? 'Library' : 'Timeline'}
          </button>
          <button
            type="button"
            onClick={handleHeaderOpenMedia}
            className="hover:text-[#f4f4f5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Open Media
          </button>
        </nav>

        <button
          type="button"
          onClick={handleHeaderExport}
          disabled={mode === 'photo' ? !loadedImage : videoClips.length === 0}
          className="h-10 px-4 rounded-lg bg-[#f2b705] hover:bg-[#e5ad04] disabled:opacity-50 text-[#0b0b0d] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {mode === 'photo' ? 'Export Photo' : 'Export Video'}
        </button>
      </header>

      {/* Main Workspace */}
      <main
        id="top"
        className="flex-1 w-full max-w-[1380px] mx-auto px-5 sm:px-8 py-5 sm:py-7 flex flex-col gap-6"
      >
        {/* Workspace toolbar with Photo / Video switcher */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Editor workspace"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#121216] border border-[#232329]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'photo'}
              onClick={() => setMode('photo')}
              className={`h-9 px-4 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'photo'
                  ? 'bg-[#24242b] text-[#f4f4f5]'
                  : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
              }`}
            >
              Photo Editor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'video'}
              onClick={() => setMode('video')}
              className={`h-9 px-4 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'video'
                  ? 'bg-[#24242b] text-[#f4f4f5]'
                  : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
              }`}
            >
              Video Editor
            </button>
          </div>

          <p className="text-xs text-[#a1a1aa]">
            {mode === 'photo'
              ? 'Adjust light, color, presets, and crop · Private in your browser'
              : 'Import video clips or photos · Trim, split, grade, and export'}
          </p>
        </div>

        {mode === 'photo' ? (
          <div className="flex flex-col gap-7">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_336px] gap-6 items-stretch">
              <PhotoCanvasStage
                image={loadedImage}
                edits={currentEdits}
                canUndo={currentHistory.past.length > 0}
                canRedo={currentHistory.future.length > 0}
                comparing={comparing}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onReset={handleResetPhoto}
                onToggleCompare={() => setComparing((c) => !c)}
                onFileDrop={addFileAsPhoto}
                onSendToVideo={() => void handleSendPhotoToVideo()}
              />

              <PhotoInspector
                activeTab={activeTab}
                onTabChange={setActiveTab}
                activePhotoUrl={activePhoto.url}
                edits={currentEdits}
                onLiveChange={handleLiveChange}
                onCommitChange={handleCommitChange}
                onApplyPreset={handleApplyPreset}
              />
            </div>

            <PhotoFilmstrip
              photos={photos}
              activeId={activePhoto.id}
              editedIds={editedIds}
              onSelect={(id) => {
                setActivePhotoId(id);
                setComparing(false);
              }}
              onOpenPicker={() => fileInputRef.current?.click()}
              onRemoveUpload={handleRemoveUpload}
            />
          </div>
        ) : (
          <VideoEditorWorkspace
            clips={videoClips}
            settings={videoSettings}
            onClipsChange={setVideoClips}
            onSettingsChange={setVideoSettings}
            exportSignal={videoExportSignal}
            openMediaSignal={videoOpenMediaSignal}
            jumpTimelineSignal={videoTimelineSignal}
          />
        )}
      </main>

      <footer className="px-5 sm:px-8 py-5 border-t border-[#1b1b20] text-xs text-[#71717a]">
        <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Framelet — All photo and video edits stay locally in your browser.</span>
          <span>
            {mode === 'photo'
              ? 'Click any adjustment label to reset · \\ toggles compare'
              : 'Space to play or pause · S splits clip at playhead'}
          </span>
        </div>
      </footer>

      <PhotoExportModal
        open={photoExportOpen}
        image={loadedImage}
        photoName={activePhoto.name}
        edits={currentEdits}
        onClose={() => setPhotoExportOpen(false)}
      />
    </div>
  );
}
