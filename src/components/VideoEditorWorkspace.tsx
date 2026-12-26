import {
  AlignCenter,
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Copy,
  Film,
  ImagePlus,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Scissors,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AmbientPadController } from '../lib/videoAudio';
import { VideoExportResult, exportVideoProject } from '../lib/videoExporter';
import { createVideoElement, loadImageCached, probeVideoFile } from '../lib/videoMedia';
import { renderVideoComposition } from '../lib/videoRenderer';
import {
  DEFAULT_VIDEO_CLIPS,
  DEFAULT_VIDEO_SETTINGS,
  VIDEO_PRESET_PHOTOS,
  VIDEO_SOLID_SWATCHES,
  VideoAspectRatio,
  VideoClip,
  VideoColorLook,
  VideoInspectorTab,
  VideoMotionStyle,
  VideoProjectSettings,
  VideoTextAlign,
  VideoTransitionStyle,
  formatTimecode,
  getClipTimelineRanges,
  getEffectiveDuration,
  getTotalVideoDuration,
  getVideoDimensions,
} from '../types/video';
import { VideoExportModal } from './VideoExportModal';

interface VideoEditorWorkspaceProps {
  clips: VideoClip[];
  settings: VideoProjectSettings;
  onClipsChange: React.Dispatch<React.SetStateAction<VideoClip[]>>;
  onSettingsChange: React.Dispatch<React.SetStateAction<VideoProjectSettings>>;
  exportSignal: number; // increments when header Export button is clicked
  openMediaSignal: number; // increments when header Open Media button is clicked
  jumpTimelineSignal: number;
}

export function VideoEditorWorkspace({
  clips,
  settings,
  onClipsChange,
  onSettingsChange,
  exportSignal,
  openMediaSignal,
  jumpTimelineSignal,
}: VideoEditorWorkspaceProps) {
  const [selectedClipId, setSelectedClipId] = useState<string>(
    clips[0]?.id ?? DEFAULT_VIDEO_CLIPS[0].id
  );
  const [inspectorTab, setInspectorTab] = useState<VideoInspectorTab>('clip');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [activeClipIndex, setActiveClipIndex] = useState(0);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  // Export state
  const [exportOpen, setExportOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState<'recording' | 'done' | 'error'>('recording');
  const [exportProgress, setExportProgress] = useState(0);
  const [exportSec, setExportSec] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<VideoExportResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioPadRef = useRef<AmbientPadController | null>(null);
  const musicElRef = useRef<HTMLAudioElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const currentTimeRef = useRef(0);
  const clipsRef = useRef(clips);
  const settingsRef = useRef(settings);
  const rangesRef = useRef(getClipTimelineRanges(clips));
  const totalDurRef = useRef(getTotalVideoDuration(clips));
  const activeVideoSrcRef = useRef<string | null>(null);

  const ranges = useMemo(() => getClipTimelineRanges(clips), [clips]);
  const totalDuration = useMemo(() => getTotalVideoDuration(clips), [clips]);

  clipsRef.current = clips;
  settingsRef.current = settings;
  rangesRef.current = ranges;
  totalDurRef.current = totalDuration;

  const selectedIndex = useMemo(() => {
    const idx = clips.findIndex((c) => c.id === selectedClipId);
    return idx >= 0 ? idx : 0;
  }, [clips, selectedClipId]);

  const selectedClip = clips[selectedIndex] ?? null;

  const dims = getVideoDimensions(settings.aspectRatio);
  const isPortrait = settings.aspectRatio === '9:16';

  // Ensure selected clip ID stays valid if clips change (e.g. photo sent from Photo tab)
  useEffect(() => {
    if (clips.length > 0 && !clips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(clips[clips.length - 1].id);
    }
  }, [clips, selectedClipId]);

  // Preload images & video elements
  useEffect(() => {
    let cancelled = false;
    const imgUrls = new Set<string>();
    const vidUrls = new Set<string>();

    for (const c of clips) {
      if (c.kind === 'image' && c.src) imgUrls.add(c.src);
      if (c.thumbnailUrl) imgUrls.add(c.thumbnailUrl);
      if (c.kind === 'video' && c.src) vidUrls.add(c.src);
    }

    const imgPromises = Array.from(imgUrls).map((u) =>
      loadImageCached(u, imageCacheRef.current)
    );

    vidUrls.forEach((u) => {
      if (!videoCacheRef.current.has(u)) {
        const el = createVideoElement(u);
        el.addEventListener('loadeddata', () => {
          if (!cancelled) setMediaVersion((v) => v + 1);
        });
        videoCacheRef.current.set(u, el);
      }
    });

    void Promise.all(imgPromises).then(() => {
      if (!cancelled) setMediaVersion((v) => v + 1);
    });

    return () => {
      cancelled = true;
    };
  }, [clips]);

  // Sync canvas dimensions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
  }, [dims.width, dims.height]);

  // Manage background music element
  useEffect(() => {
    if (!settings.musicUrl) {
      if (musicElRef.current) {
        musicElRef.current.pause();
        musicElRef.current = null;
      }
      return;
    }
    const el = new Audio(settings.musicUrl);
    el.loop = true;
    el.volume = settings.musicVolume;
    musicElRef.current = el;
    return () => {
      el.pause();
      if (musicElRef.current === el) musicElRef.current = null;
    };
  }, [settings.musicUrl]);

  useEffect(() => {
    if (musicElRef.current) {
      musicElRef.current.volume = settings.musicVolume;
    }
  }, [settings.musicVolume]);

  const pauseAllVideos = useCallback(() => {
    videoCacheRef.current.forEach((v) => {
      if (!v.paused) v.pause();
    });
    activeVideoSrcRef.current = null;
  }, []);

  const syncActiveVideo = useCallback(
    (time: number, playing: boolean) => {
      const list = clipsRef.current;
      const r = rangesRef.current;
      if (list.length === 0 || r.length === 0) return;

      let idx = 0;
      for (let i = 0; i < r.length; i++) {
        if (time >= r[i].start) idx = i;
      }
      const clip = list[idx];
      const localTime = Math.max(0, time - r[idx].start);

      if (clip.kind !== 'video' || !clip.src) {
        if (activeVideoSrcRef.current) {
          videoCacheRef.current.get(activeVideoSrcRef.current)?.pause();
          activeVideoSrcRef.current = null;
        }
        return;
      }

      const vid = videoCacheRef.current.get(clip.src);
      if (!vid) return;

      const targetSrcTime = Math.min(
        clip.trimEnd,
        Math.max(clip.trimStart, clip.trimStart + localTime * (clip.speed || 1))
      );

      vid.muted = !playing || clip.muted || clip.volume <= 0;
      vid.volume = Math.max(0, Math.min(1, clip.volume));
      vid.playbackRate = clip.speed || 1;

      if (playing) {
        if (activeVideoSrcRef.current !== clip.src) {
          if (activeVideoSrcRef.current) {
            videoCacheRef.current.get(activeVideoSrcRef.current)?.pause();
          }
          activeVideoSrcRef.current = clip.src;
          try {
            vid.currentTime = targetSrcTime;
          } catch {
            // ignore
          }
          void vid.play().catch(() => undefined);
        } else {
          if (Math.abs(vid.currentTime - targetSrcTime) > 0.35) {
            try {
              vid.currentTime = targetSrcTime;
            } catch {
              // ignore
            }
          }
          if (vid.paused) void vid.play().catch(() => undefined);
        }
      } else {
        if (!vid.paused) vid.pause();
        if (Math.abs(vid.currentTime - targetSrcTime) > 0.08) {
          try {
            vid.currentTime = targetSrcTime;
          } catch {
            // ignore
          }
        }
      }
    },
    []
  );

  const drawFrameAt = useCallback((time: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { activeClipIndex: idx } = renderVideoComposition(
      ctx,
      clipsRef.current,
      time,
      settingsRef.current,
      imageCacheRef.current,
      videoCacheRef.current
    );
    setActiveClipIndex(idx);
    if (settingsRef.current.ambientAudio && audioPadRef.current && !settingsRef.current.musicUrl) {
      audioPadRef.current.setClip(idx);
    }
  }, []);

  // Redraw immediately when paused or props change
  useEffect(() => {
    if (!isPlaying) syncActiveVideo(currentTimeRef.current, false);
    drawFrameAt(currentTimeRef.current);
  }, [drawFrameAt, syncActiveVideo, clips, settings, mediaVersion, isPlaying]);

  // Ambient / music playback state
  useEffect(() => {
    if (isPlaying) {
      if (settings.musicUrl && musicElRef.current) {
        audioPadRef.current?.stop();
        try {
          musicElRef.current.currentTime =
            currentTimeRef.current % Math.max(1, musicElRef.current.duration || 60);
        } catch {
          // ignore
        }
        void musicElRef.current.play().catch(() => undefined);
      } else if (settings.ambientAudio) {
        musicElRef.current?.pause();
        if (!audioPadRef.current) audioPadRef.current = new AmbientPadController();
        audioPadRef.current.start(activeClipIndex);
      } else {
        audioPadRef.current?.stop();
        musicElRef.current?.pause();
      }
    } else {
      audioPadRef.current?.stop();
      musicElRef.current?.pause();
      pauseAllVideos();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, settings.ambientAudio, settings.musicUrl]);

  // RAF playback loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const dur = totalDurRef.current;

      let next = currentTimeRef.current + dt;
      if (next >= dur) {
        if (settingsRef.current.loop && dur > 0) {
          next = next % dur;
          if (musicElRef.current && settingsRef.current.musicUrl) {
            try {
              musicElRef.current.currentTime = 0;
            } catch {
              // ignore
            }
          }
        } else {
          next = dur;
          currentTimeRef.current = next;
          setCurrentTime(next);
          syncActiveVideo(next, false);
          drawFrameAt(next);
          setIsPlaying(false);
          return;
        }
      }

      currentTimeRef.current = next;
      setCurrentTime(next);
      syncActiveVideo(next, true);
      drawFrameAt(next);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawFrameAt, syncActiveVideo]);

  // Clamp playhead if timeline shrinks
  useEffect(() => {
    if (currentTimeRef.current > totalDuration) {
      currentTimeRef.current = Math.max(0, totalDuration);
      setCurrentTime(currentTimeRef.current);
    }
  }, [totalDuration]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      audioPadRef.current?.dispose();
      exportAbortRef.current?.abort();
      musicElRef.current?.pause();
      pauseAllVideos();
    };
  }, [pauseAllVideos]);

  useEffect(() => {
    return () => {
      if (exportResult?.url) URL.revokeObjectURL(exportResult.url);
    };
  }, [exportResult]);

  // Header triggers
  const lastExportSignal = useRef(exportSignal);
  const lastOpenSignal = useRef(openMediaSignal);
  const lastTimelineSignal = useRef(jumpTimelineSignal);

  const handleStartExport = useCallback(() => {
    setIsPlaying(false);
    pauseAllVideos();
    if (exportResult?.url) URL.revokeObjectURL(exportResult.url);
    setExportResult(null);
    setExportError(null);
    setExportProgress(0);
    setExportSec(0);
    setExportStatus('recording');
    setExportOpen(true);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    void exportVideoProject({
      clips,
      settings,
      imageCache: imageCacheRef.current,
      signal: controller.signal,
      onProgress: (pct, sec) => {
        setExportProgress(pct);
        setExportSec(sec);
      },
    })
      .then((res) => {
        setExportResult(res);
        setExportProgress(100);
        setExportSec(totalDuration);
        setExportStatus('done');
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setExportOpen(false);
          return;
        }
        setExportError(err instanceof Error ? err.message : 'Unable to export video.');
        setExportStatus('error');
      });
  }, [clips, settings, exportResult, totalDuration, pauseAllVideos]);

  useEffect(() => {
    if (exportSignal !== lastExportSignal.current) {
      lastExportSignal.current = exportSignal;
      handleStartExport();
    }
  }, [exportSignal, handleStartExport]);

  useEffect(() => {
    if (openMediaSignal !== lastOpenSignal.current) {
      lastOpenSignal.current = openMediaSignal;
      mediaInputRef.current?.click();
    }
  }, [openMediaSignal]);

  useEffect(() => {
    if (jumpTimelineSignal !== lastTimelineSignal.current) {
      lastTimelineSignal.current = jumpTimelineSignal;
      document.getElementById('video-timeline')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [jumpTimelineSignal]);

  // Handlers
  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && currentTimeRef.current >= totalDurRef.current - 0.05) {
        currentTimeRef.current = 0;
        setCurrentTime(0);
      }
      return !prev;
    });
  }, []);

  const handleSeek = useCallback(
    (time: number) => {
      const clamped = Math.max(0, Math.min(totalDuration, time));
      currentTimeRef.current = clamped;
      setCurrentTime(clamped);
      syncActiveVideo(clamped, isPlaying);
      drawFrameAt(clamped);
    },
    [totalDuration, isPlaying, syncActiveVideo, drawFrameAt]
  );

  const handleUpdateClip = useCallback(
    (id: string, patch: Partial<VideoClip>) => {
      onClipsChange((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    },
    [onClipsChange]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<VideoProjectSettings>) => {
      onSettingsChange((prev) => ({ ...prev, ...patch }));
    },
    [onSettingsChange]
  );

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      setImportError(null);
      const list = Array.from(files);
      for (const file of list) {
        if (file.type.startsWith('video/')) {
          const url = URL.createObjectURL(file);
          try {
            const info = await probeVideoFile(url);
            const name = file.name.replace(/\.[^.]+$/, '') || 'Video clip';
            const id = `vid-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            const newClip: VideoClip = {
              id,
              kind: 'video',
              name,
              src: url,
              thumbnailUrl: info.thumbnailUrl ?? undefined,
              solidColor: '#141518',
              sourceDuration: info.duration,
              trimStart: 0,
              trimEnd: info.duration,
              speed: 1,
              volume: 1,
              muted: false,
              title: '',
              caption: '',
              textAlign: 'bottom-left',
              scrim: true,
            };
            onClipsChange((prev) => [...prev, newClip]);
            setSelectedClipId(id);
            setInspectorTab('clip');
          } catch (err) {
            URL.revokeObjectURL(url);
            setImportError(err instanceof Error ? err.message : 'Unable to load video clip.');
          }
        } else if (file.type.startsWith('image/')) {
          const url = URL.createObjectURL(file);
          const name = file.name.replace(/\.[^.]+$/, '') || 'Photo';
          const id = `img-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          const newClip: VideoClip = {
            id,
            kind: 'image',
            name,
            src: url,
            thumbnailUrl: url,
            solidColor: '#1e293b',
            sourceDuration: 4,
            trimStart: 0,
            trimEnd: 4,
            speed: 1,
            volume: 1,
            muted: false,
            title: '',
            caption: '',
            textAlign: 'bottom-left',
            scrim: true,
          };
          onClipsChange((prev) => [...prev, newClip]);
          setSelectedClipId(id);
          setInspectorTab('clip');
        }
      }
    },
    [onClipsChange]
  );

  const handleMusicUpload = (file: File) => {
    if (!file.type.startsWith('audio/')) return;
    if (settings.musicUrl) URL.revokeObjectURL(settings.musicUrl);
    const url = URL.createObjectURL(file);
    handleUpdateSettings({
      musicUrl: url,
      musicName: file.name.replace(/\.[^.]+$/, '') || 'Audio track',
      ambientAudio: false,
    });
  };

  // Can we split the current clip at playhead?
  const activeRange = ranges[activeClipIndex];
  const canSplitAtPlayhead = Boolean(
    activeRange &&
      clips.length < 12 &&
      currentTime - activeRange.start >= 0.35 &&
      activeRange.end - currentTime >= 0.35
  );

  const handleSplitAtPlayhead = useCallback(() => {
    if (!activeRange || !canSplitAtPlayhead) return;
    const clip = clips[activeRange.index];
    const localOffset = currentTime - activeRange.start;
    const splitSourcePoint = clip.trimStart + localOffset * (clip.speed || 1);

    const firstHalf: VideoClip = {
      ...clip,
      id: `${clip.id}-a-${Date.now()}`,
      trimEnd: Number(splitSourcePoint.toFixed(2)),
    };
    const secondHalf: VideoClip = {
      ...clip,
      id: `${clip.id}-b-${Date.now()}`,
      name: `${clip.name} (2)`,
      trimStart: Number(splitSourcePoint.toFixed(2)),
      title: '',
      caption: '',
    };

    onClipsChange((prev) => [
      ...prev.slice(0, activeRange.index),
      firstHalf,
      secondHalf,
      ...prev.slice(activeRange.index + 1),
    ]);
    setSelectedClipId(secondHalf.id);
  }, [activeRange, canSplitAtPlayhead, clips, currentTime, onClipsChange]);

  const handleAddScene = () => {
    const preset = VIDEO_PRESET_PHOTOS[clips.length % VIDEO_PRESET_PHOTOS.length];
    const id = `scene-${Date.now()}`;
    const newClip: VideoClip = {
      id,
      kind: 'image',
      name: preset.label,
      src: preset.url,
      thumbnailUrl: preset.url,
      solidColor: '#1E293B',
      sourceDuration: 4,
      trimStart: 0,
      trimEnd: 4,
      speed: 1,
      volume: 1,
      muted: false,
      title: `Scene ${clips.length + 1}`,
      caption: '',
      textAlign: 'bottom-left',
      scrim: true,
    };
    onClipsChange((prev) => [...prev, newClip]);
    setSelectedClipId(id);
    setInspectorTab('text');
  };

  const handleDuplicateClip = (id: string) => {
    onClipsChange((prev) => {
      if (prev.length >= 12) return prev;
      const idx = prev.findIndex((c) => c.id === id);
      if (idx < 0) return prev;
      const copy: VideoClip = {
        ...prev[idx],
        id: `copy-${Date.now()}`,
        name: `${prev[idx].name} copy`,
      };
      setSelectedClipId(copy.id);
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
  };

  const handleMoveClip = (idx: number, dir: -1 | 1) => {
    onClipsChange((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleDeleteClip = (id: string) => {
    onClipsChange((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.findIndex((c) => c.id === id);
      const next = prev.filter((c) => c.id !== id);
      const fallback = next[Math.max(0, idx - 1)] ?? next[0];
      setSelectedClipId(fallback.id);
      return next;
    });
  };

  const handleResetDemo = () => {
    setIsPlaying(false);
    pauseAllVideos();
    onClipsChange(DEFAULT_VIDEO_CLIPS);
    onSettingsChange(DEFAULT_VIDEO_SETTINGS);
    setSelectedClipId(DEFAULT_VIDEO_CLIPS[0].id);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setImportError(null);
  };

  const handleDownloadExport = () => {
    if (!exportResult) return;
    const a = document.createElement('a');
    a.href = exportResult.url;
    a.download = `framelet-video.${exportResult.extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Space to play/pause inside video editor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (typing || exportOpen) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 's' && canSplitAtPlayhead) {
        e.preventDefault();
        handleSplitAtPlayhead();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exportOpen, handleTogglePlay, canSplitAtPlayhead, handleSplitAtPlayhead]);

  const progressPct = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;

  return (
    <div className="flex flex-col gap-7">
      <input
        ref={mediaInputRef}
        type="file"
        accept="video/*,image/*"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={musicInputRef}
        type="file"
        accept="audio/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleMusicUpload(f);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Main 2-column stage + inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-stretch">
        {/* Screening Stage */}
        <section
          aria-label="Video preview"
          className="flex flex-col min-w-0"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer.files?.length) {
              void handleImportFiles(e.dataTransfer.files);
            }
          }}
        >
          <div
            className={`relative w-full bg-[#060608] border rounded-xl overflow-hidden flex items-center justify-center p-4 sm:p-5 min-h-[360px] lg:min-h-[500px] transition-colors ${
              isDragOver ? 'border-[#f2b705] bg-[#131109]' : 'border-[#232329]'
            }`}
          >
            <div
              className={`relative rounded-lg overflow-hidden bg-[#0b0b0d] shadow-2xl shadow-black/70 transition-all duration-200 ${
                isPortrait
                  ? 'h-[420px] lg:h-[490px] aspect-[9/16]'
                  : 'w-full aspect-video max-h-[500px]'
              }`}
            >
              <canvas
                ref={canvasRef}
                width={dims.width}
                height={dims.height}
                onClick={handleTogglePlay}
                role="img"
                aria-label="Video editor preview canvas"
                className="w-full h-full block cursor-pointer"
              />

              {!isPlaying && (
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label="Play video"
                  className="absolute inset-0 flex items-center justify-center bg-black/15 hover:bg-black/25 transition-colors cursor-pointer group"
                >
                  <span className="w-16 h-16 rounded-full bg-[#f4f4f5]/92 text-[#0b0b0d] flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105">
                    <Play className="w-6 h-6 ml-0.5 fill-current" />
                  </span>
                </button>
              )}
            </div>

            {isDragOver && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#0b0b0d]/75 gap-2">
                <Upload className="w-6 h-6 text-[#f2b705]" />
                <span className="text-sm font-medium text-[#f4f4f5]">
                  Drop video or photo to add to timeline
                </span>
              </div>
            )}
          </div>

          {importError && (
            <div className="mt-3 px-3.5 py-2 rounded-lg bg-[#2a181a] border border-[#5c2b30] text-xs text-[#fca5a5] flex items-center justify-between gap-2">
              <span>{importError}</span>
              <button
                type="button"
                onClick={() => setImportError(null)}
                aria-label="Dismiss message"
                className="text-[#fca5a5] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Transport Bar */}
          <div className="mt-4 flex flex-col gap-3">
            <div className="relative flex items-center h-6">
              <div className="w-full h-1.5 bg-[#232329] rounded-full relative overflow-hidden">
                <div
                  className="h-full bg-[#f2b705] rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
                {ranges.slice(1).map((r) => (
                  <span
                    key={r.clipId}
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-px bg-[#0b0b0d]/90"
                    style={{ left: `${(r.start / Math.max(0.1, totalDuration)) * 100}%` }}
                  />
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, totalDuration)}
                step={0.05}
                value={Math.min(currentTime, totalDuration)}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                aria-label="Seek video timeline"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="inline-flex items-center justify-center gap-2 min-w-[92px] h-10 px-4 rounded-lg bg-[#1c1c21] hover:bg-[#26262d] text-[#f4f4f5] text-sm font-medium border border-[#2c2c34] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleSeek(0)}
                  aria-label="Restart"
                  title="Restart"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-[#141418] hover:bg-[#1f1f25] text-[#d4d4d8] border border-[#232329] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleSplitAtPlayhead}
                  disabled={!canSplitAtPlayhead}
                  title="Split clip at playhead (S)"
                  className="inline-flex items-center gap-1.5 h-10 px-3 rounded-lg bg-[#141418] hover:bg-[#1f1f25] disabled:opacity-35 disabled:cursor-not-allowed text-xs font-medium text-[#d4d4d8] border border-[#232329] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Split</span>
                </button>

                <span className="ml-1 font-mono tabular-nums text-xs sm:text-sm text-[#e4e4e7] whitespace-nowrap">
                  {formatTimecode(currentTime)}
                  <span className="text-[#71717a] mx-1.5">/</span>
                  <span className="text-[#a1a1aa]">{formatTimecode(totalDuration)}</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden xl:inline text-xs text-[#a1a1aa] tabular-nums mr-1 whitespace-nowrap">
                  {dims.width} × {dims.height}
                  <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
                  30 fps
                </span>

                <button
                  type="button"
                  onClick={() =>
                    handleUpdateSettings({ ambientAudio: !settings.ambientAudio })
                  }
                  aria-pressed={settings.ambientAudio}
                  disabled={Boolean(settings.musicUrl)}
                  title={
                    settings.musicUrl
                      ? 'Using uploaded audio track'
                      : settings.ambientAudio
                        ? 'Ambient sound on'
                        : 'Ambient sound off'
                  }
                  className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                    settings.ambientAudio && !settings.musicUrl
                      ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                      : 'bg-[#141418] border-[#232329] text-[#a1a1aa] hover:text-[#f4f4f5]'
                  }`}
                >
                  {settings.ambientAudio || settings.musicUrl ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4" />
                  )}
                  <span>{settings.musicUrl ? 'Music' : 'Sound'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleUpdateSettings({ loop: !settings.loop })}
                  aria-pressed={settings.loop}
                  aria-label="Toggle loop"
                  title={settings.loop ? 'Loop on' : 'Loop off'}
                  className={`inline-flex items-center justify-center w-10 h-10 rounded-lg border transition-colors cursor-pointer ${
                    settings.loop
                      ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                      : 'bg-[#141418] border-[#232329] text-[#a1a1aa] hover:text-[#f4f4f5]'
                  }`}
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right Inspector */}
        <aside
          aria-label="Video clip controls"
          className="bg-[#121216] border border-[#232329] rounded-xl p-5 flex flex-col gap-5 h-full"
        >
          <div
            role="tablist"
            aria-label="Video editor tabs"
            className="grid grid-cols-3 gap-1 p-1 bg-[#0b0b0d] border border-[#232329] rounded-lg"
          >
            {(
              [
                { id: 'clip', label: 'Clip' },
                { id: 'text', label: 'Text' },
                { id: 'style', label: 'Style' },
              ] as Array<{ id: VideoInspectorTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={inspectorTab === tab.id}
                onClick={() => setInspectorTab(tab.id)}
                className={`h-9 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  inspectorTab === tab.id
                    ? 'bg-[#222228] text-[#f4f4f5]'
                    : 'text-[#a1a1aa] hover:text-[#f4f4f5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Clip Tab */}
          {inspectorTab === 'clip' && selectedClip && (
            <div className="flex flex-col gap-5">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#232329]">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#f4f4f5] font-[family-name:var(--font-display)] truncate">
                    {selectedClip.name}
                  </h2>
                  <p className="text-xs text-[#a1a1aa] mt-0.5 tabular-nums">
                    {selectedClip.kind === 'video'
                      ? 'Video clip'
                      : selectedClip.kind === 'image'
                        ? 'Photo scene'
                        : 'Color card'}
                    <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
                    {getEffectiveDuration(selectedClip).toFixed(1)}s
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDuplicateClip(selectedClip.id)}
                    title="Duplicate clip"
                    aria-label="Duplicate clip"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1a1a20] hover:bg-[#25252c] text-[#d4d4d8] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveClip(selectedIndex, -1)}
                    disabled={selectedIndex === 0}
                    title="Move earlier"
                    aria-label="Move clip earlier"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1a1a20] hover:bg-[#25252c] disabled:opacity-35 disabled:cursor-not-allowed text-[#d4d4d8] transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMoveClip(selectedIndex, 1)}
                    disabled={selectedIndex >= clips.length - 1}
                    title="Move later"
                    aria-label="Move clip later"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1a1a20] hover:bg-[#25252c] disabled:opacity-35 disabled:cursor-not-allowed text-[#d4d4d8] transition-colors cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteClip(selectedClip.id)}
                    disabled={clips.length <= 1}
                    title="Delete clip"
                    aria-label="Delete clip"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1a1a20] hover:bg-[#3a1f22] disabled:opacity-35 disabled:cursor-not-allowed text-[#d4d4d8] hover:text-[#fca5a5] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Trim controls for video clips, Duration for photo/solid */}
              {selectedClip.kind === 'video' ? (
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="trim-start" className="text-[#d4d4d8] font-medium">
                        Trim start
                      </label>
                      <span className="font-mono tabular-nums text-[#f2b705]">
                        {selectedClip.trimStart.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      id="trim-start"
                      type="range"
                      min={0}
                      max={Math.max(0.2, selectedClip.trimEnd - 0.3)}
                      step={0.1}
                      value={selectedClip.trimStart}
                      onChange={(e) =>
                        handleUpdateClip(selectedClip.id, {
                          trimStart: parseFloat(e.target.value),
                        })
                      }
                      className="studio-slider"
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="trim-end" className="text-[#d4d4d8] font-medium">
                        Trim end
                      </label>
                      <span className="font-mono tabular-nums text-[#f2b705]">
                        {selectedClip.trimEnd.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      id="trim-end"
                      type="range"
                      min={Math.min(selectedClip.sourceDuration, selectedClip.trimStart + 0.3)}
                      max={selectedClip.sourceDuration}
                      step={0.1}
                      value={selectedClip.trimEnd}
                      onChange={(e) =>
                        handleUpdateClip(selectedClip.id, {
                          trimEnd: parseFloat(e.target.value),
                        })
                      }
                      className="studio-slider"
                    />
                  </div>

                  {/* Speed */}
                  <div className="flex flex-col gap-2 pt-1">
                    <span className="text-xs font-medium text-[#d4d4d8]">Speed</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[0.5, 1, 1.5, 2].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => handleUpdateClip(selectedClip.id, { speed: spd })}
                          className={`h-9 rounded-lg border text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                            selectedClip.speed === spd
                              ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                              : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                          }`}
                        >
                          {spd}×
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Clip Volume */}
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#d4d4d8] font-medium">Clip volume</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateClip(selectedClip.id, { muted: !selectedClip.muted })
                        }
                        className="text-[#f2b705] hover:text-[#f8d35e] cursor-pointer"
                      >
                        {selectedClip.muted ? 'Unmute' : 'Mute'}
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={selectedClip.muted ? 0 : Math.round(selectedClip.volume * 100)}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10) / 100;
                        handleUpdateClip(selectedClip.id, { volume: v, muted: v === 0 });
                      }}
                      className="studio-slider"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="clip-duration" className="text-[#d4d4d8] font-medium">
                        Duration
                      </label>
                      <span className="font-mono tabular-nums text-[#f2b705]">
                        {selectedClip.trimEnd.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      id="clip-duration"
                      type="range"
                      min={1.5}
                      max={10}
                      step={0.5}
                      value={selectedClip.trimEnd}
                      onChange={(e) => {
                        const d = parseFloat(e.target.value);
                        handleUpdateClip(selectedClip.id, {
                          sourceDuration: d,
                          trimStart: 0,
                          trimEnd: d,
                        });
                      }}
                      className="studio-slider"
                    />
                  </div>

                  {/* Presets & solid swatches */}
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-[#d4d4d8]">Background photo</span>
                    <div className="grid grid-cols-3 gap-2">
                      {VIDEO_PRESET_PHOTOS.map((p) => {
                        const active =
                          selectedClip.kind === 'image' && selectedClip.src === p.url;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              handleUpdateClip(selectedClip.id, {
                                kind: 'image',
                                name: p.label,
                                src: p.url,
                                thumbnailUrl: p.url,
                              })
                            }
                            className={`aspect-video rounded-md overflow-hidden border cursor-pointer ${
                              active
                                ? 'border-[#f2b705] ring-1 ring-[#f2b705]'
                                : 'border-[#2b2b33] hover:border-[#52525b]'
                            }`}
                          >
                            <img
                              src={p.url}
                              alt={p.label}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-medium text-[#d4d4d8]">Solid color card</span>
                    <div className="flex items-center gap-2">
                      {VIDEO_SOLID_SWATCHES.map((s) => (
                        <button
                          key={s.hex}
                          type="button"
                          title={s.label}
                          aria-label={`Use ${s.label} card`}
                          onClick={() =>
                            handleUpdateClip(selectedClip.id, {
                              kind: 'solid',
                              solidColor: s.hex,
                            })
                          }
                          className={`w-8 h-8 rounded-full border-2 cursor-pointer hover:scale-105 transition-transform ${
                            selectedClip.kind === 'solid' && selectedClip.solidColor === s.hex
                              ? 'border-[#f2b705]'
                              : 'border-[#33333c]'
                          }`}
                          style={{ backgroundColor: s.hex }}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* Background music upload */}
              <div className="pt-4 border-t border-[#232329] flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#d4d4d8]">Audio track</span>
                  <button
                    type="button"
                    onClick={() => musicInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f2b705] hover:text-[#f8d35e] cursor-pointer"
                  >
                    <Music className="w-3.5 h-3.5" />
                    <span>{settings.musicUrl ? 'Replace' : 'Add music'}</span>
                  </button>
                </div>
                {settings.musicUrl && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs text-[#a1a1aa]">
                      <span className="truncate max-w-[200px]">{settings.musicName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (settings.musicUrl) URL.revokeObjectURL(settings.musicUrl);
                          handleUpdateSettings({ musicUrl: null, musicName: null });
                        }}
                        className="text-[#fca5a5] hover:text-white cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(settings.musicVolume * 100)}
                      onChange={(e) =>
                        handleUpdateSettings({
                          musicVolume: parseInt(e.target.value, 10) / 100,
                        })
                      }
                      aria-label="Music volume"
                      className="studio-slider"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Text Tab */}
          {inspectorTab === 'text' && selectedClip && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="vid-title" className="text-xs font-medium text-[#d4d4d8]">
                  Headline
                </label>
                <input
                  id="vid-title"
                  type="text"
                  maxLength={48}
                  value={selectedClip.title}
                  onChange={(e) =>
                    handleUpdateClip(selectedClip.id, { title: e.target.value })
                  }
                  placeholder="Optional title overlay"
                  className="h-10 px-3 rounded-lg bg-[#0b0b0d] border border-[#2b2b33] text-sm text-[#f4f4f5] placeholder:text-[#63636e] focus:border-[#f2b705] focus:outline-none transition-colors"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="vid-caption" className="text-xs font-medium text-[#d4d4d8]">
                  Caption
                </label>
                <textarea
                  id="vid-caption"
                  rows={3}
                  maxLength={110}
                  value={selectedClip.caption}
                  onChange={(e) =>
                    handleUpdateClip(selectedClip.id, { caption: e.target.value })
                  }
                  placeholder="Optional subtitle line"
                  className="p-3 rounded-lg bg-[#0b0b0d] border border-[#2b2b33] text-sm text-[#f4f4f5] placeholder:text-[#63636e] focus:border-[#f2b705] focus:outline-none transition-colors resize-none"
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <span className="text-xs font-medium text-[#d4d4d8]">Placement</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'bottom-left', label: 'Bottom', icon: AlignLeft },
                      { id: 'center', label: 'Center', icon: AlignCenter },
                      { id: 'top-left', label: 'Top', icon: ArrowUp },
                    ] as Array<{
                      id: VideoTextAlign;
                      label: string;
                      icon: React.ComponentType<{ className?: string }>;
                    }>
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleUpdateClip(selectedClip.id, { textAlign: id })}
                      className={`inline-flex items-center justify-center gap-1.5 h-10 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        selectedClip.textAlign === id
                          ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                          : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#232329] flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-[#d4d4d8]">Contrast shade</p>
                  <p className="text-xs text-[#71717a]">Keeps text legible over bright frames</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedClip.scrim}
                  onClick={() =>
                    handleUpdateClip(selectedClip.id, { scrim: !selectedClip.scrim })
                  }
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                    selectedClip.scrim ? 'bg-[#f2b705]' : 'bg-[#2b2b33]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-[#0b0b0d] transition-transform duration-150 ${
                      selectedClip.scrim ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Style Tab */}
          {inspectorTab === 'style' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-[#d4d4d8]">Aspect ratio</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: '16:9', label: '16:9 Wide' },
                      { id: '9:16', label: '9:16 Vertical' },
                    ] as Array<{ id: VideoAspectRatio; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleUpdateSettings({ aspectRatio: opt.id })}
                      className={`h-9 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        settings.aspectRatio === opt.id
                          ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                          : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-[#d4d4d8]">Color look</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'natural', label: 'Natural' },
                      { id: 'warm', label: 'Warm Film' },
                      { id: 'cool', label: 'Cool Dusk' },
                      { id: 'noir', label: 'Noir' },
                    ] as Array<{ id: VideoColorLook; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleUpdateSettings({ look: opt.id })}
                      className={`h-9 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        settings.look === opt.id
                          ? 'bg-[#2a2414] border-[#8c6b0a] text-[#f8d35e]'
                          : 'bg-[#0b0b0d] border-[#2b2b33] text-[#a1a1aa] hover:text-[#f4f4f5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[#d4d4d8]">Transition</span>
                  <select
                    value={settings.transition}
                    onChange={(e) =>
                      handleUpdateSettings({
                        transition: e.target.value as VideoTransitionStyle,
                      })
                    }
                    className="h-9 px-2.5 rounded-lg bg-[#0b0b0d] border border-[#2b2b33] text-xs text-[#f4f4f5] focus:border-[#f2b705] focus:outline-none"
                  >
                    <option value="crossfade">Crossfade</option>
                    <option value="cut">Direct Cut</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-[#d4d4d8]">Photo motion</span>
                  <select
                    value={settings.motion}
                    onChange={(e) =>
                      handleUpdateSettings({ motion: e.target.value as VideoMotionStyle })
                    }
                    className="h-9 px-2.5 rounded-lg bg-[#0b0b0d] border border-[#2b2b33] text-xs text-[#f4f4f5] focus:border-[#f2b705] focus:outline-none"
                  >
                    <option value="zoom">Slow Zoom</option>
                    <option value="pan">Gentle Pan</option>
                    <option value="static">Still</option>
                  </select>
                </div>
              </div>

              {/* Fine tone sliders */}
              <div className="flex flex-col gap-3 pt-2 border-t border-[#232329]">
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#d4d4d8]">Brightness</span>
                    <span className="font-mono tabular-nums text-[#a1a1aa]">
                      {settings.brightness > 0 ? `+${settings.brightness}` : settings.brightness}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={settings.brightness}
                    onChange={(e) =>
                      handleUpdateSettings({ brightness: parseInt(e.target.value, 10) })
                    }
                    className="studio-slider"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#d4d4d8]">Contrast</span>
                    <span className="font-mono tabular-nums text-[#a1a1aa]">
                      {settings.contrast > 0 ? `+${settings.contrast}` : settings.contrast}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={settings.contrast}
                    onChange={(e) =>
                      handleUpdateSettings({ contrast: parseInt(e.target.value, 10) })
                    }
                    className="studio-slider"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#232329] flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-[#d4d4d8]">Film grain</p>
                  <p className="text-xs text-[#71717a]">Gentle 35mm texture</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.filmGrain}
                  onClick={() => handleUpdateSettings({ filmGrain: !settings.filmGrain })}
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                    settings.filmGrain ? 'bg-[#f2b705]' : 'bg-[#2b2b33]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-[#0b0b0d] transition-transform duration-150 ${
                      settings.filmGrain ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Full-width Timeline Strip */}
      <section
        id="video-timeline"
        aria-label="Video timeline"
        className="pt-6 border-t border-[#232329]"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-baseline gap-3">
            <h2 className="text-base font-semibold text-[#f4f4f5] font-[family-name:var(--font-display)]">
              Timeline
            </h2>
            <span className="text-xs text-[#a1a1aa] tabular-nums">
              {clips.length} {clips.length === 1 ? 'clip' : 'clips'}
              <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
              {formatTimecode(totalDuration)} total
              <span aria-hidden="true" className="mx-1.5 text-[#52525b]">·</span>
              Drop MP4, WebM, or photos above
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium text-[#a1a1aa] hover:text-[#f4f4f5] hover:bg-[#19191f] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1c1c21] hover:bg-[#26262d] text-xs font-medium text-[#f4f4f5] border border-[#2b2b33] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Import media</span>
            </button>
            <button
              type="button"
              onClick={handleAddScene}
              disabled={clips.length >= 12}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#1c1c21] hover:bg-[#26262d] disabled:opacity-40 text-xs font-medium text-[#f4f4f5] border border-[#2b2b33] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add scene</span>
            </button>
          </div>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {clips.map((clip, index) => {
            const range = ranges[index];
            const isSelected = clip.id === selectedClipId;
            const isCurrent = index === activeClipIndex;
            const flexGrow = Math.max(1, range?.effectiveDuration ?? 2);
            const thumb = clip.thumbnailUrl || (clip.kind === 'image' ? clip.src : undefined);
            const showThumb = Boolean(thumb) && !brokenThumbs[clip.id];

            return (
              <button
                key={clip.id}
                type="button"
                onClick={() => {
                  setSelectedClipId(clip.id);
                  handleSeek(range?.start ?? 0);
                }}
                style={{ flexGrow, flexBasis: 0 }}
                className={`group relative min-w-[158px] h-[94px] rounded-xl overflow-hidden text-left border transition-all cursor-pointer shrink-0 ${
                  isSelected
                    ? 'border-[#f2b705] ring-1 ring-[#f2b705]/60'
                    : isCurrent
                      ? 'border-[#52525b]'
                      : 'border-[#232329] hover:border-[#3f3f46]'
                }`}
              >
                {showThumb ? (
                  <img
                    src={thumb}
                    alt={clip.name}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenThumbs((prev) => ({ ...prev, [clip.id]: true }))
                    }
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div
                    className="absolute inset-0"
                    style={{ backgroundColor: clip.solidColor }}
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15"
                />

                <div className="relative z-10 h-full p-3 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#e4e4e7]/90">
                    <span className="inline-flex items-center gap-1">
                      {clip.kind === 'video' && <Film className="w-3 h-3 text-[#f2b705]" />}
                      <span>{String(index + 1).padStart(2, '0')}</span>
                    </span>
                    <span>{(range?.effectiveDuration ?? 0).toFixed(1)}s</span>
                  </div>
                  <p className="text-sm font-medium text-[#fafaf9] truncate">
                    {clip.title || clip.name}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <VideoExportModal
        open={exportOpen}
        status={exportStatus}
        progress={exportProgress}
        currentSec={exportSec}
        totalSec={totalDuration}
        errorMessage={exportError}
        result={exportResult}
        onCancel={() => {
          exportAbortRef.current?.abort();
          setExportOpen(false);
        }}
        onClose={() => setExportOpen(false)}
        onDownload={handleDownloadExport}
      />
    </div>
  );
}
