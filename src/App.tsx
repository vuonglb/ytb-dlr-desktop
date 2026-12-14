import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  FolderOpen,
  Globe,
  Layers,
  Link2,
  Loader2,
  Monitor,
  Moon,
  Music,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Square,
  Sun,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import ErrorBoundary from './components/ErrorBoundary';
import SplitMp3Tab from './components/SplitMp3Tab';
import JoinMp3Tab from './components/JoinMp3Tab';
import { createDesktopAudioClient, createDesktopPlatformHost } from './audioClient';
import type {
  AudioFormat,
  DependencyStatus,
  DownloadMode,
  DownloadTask,
  Platform,
  ThemeMode,
  VideoFormat,
  VideoInfo,
} from './types';

function isFacebookHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'fb.watch' || h.endsWith('.fb.watch')) return true;
  if (h === 'fb.com' || h.endsWith('.fb.com')) return true;
  return h.includes('facebook.com');
}

function detectUrlPlatform(rawUrl: string): Platform | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (host.includes('tiktok.com')) return 'tiktok';
    if (host.includes('youtube.com') || host.includes('youtu.be')) return 'youtube';
    if (isFacebookHost(host)) return 'facebook';
  } catch {
    if (/tiktok\.com/i.test(trimmed)) return 'tiktok';
    if (/youtube\.com|youtu\.be/i.test(trimmed)) return 'youtube';
    if (/facebook\.com|fb\.watch|fb\.com/i.test(trimmed)) return 'facebook';
  }
  return null;
}

function getPlatformLabel(platform: Platform): string {
  if (platform === 'tiktok') return 'TikTok';
  if (platform === 'youtube') return 'YouTube';
  if (platform === 'facebook') return 'Facebook';
  return 'Media';
}

function formatQualityLabel(height: number): string {
  if (height >= 2160) return '4K (2160p)';
  if (height >= 1440) return '2K (1440p)';
  return `${height}p`;
}

function formatEstimatedSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  const kb = bytes / 1024;
  if (kb < 1024) return ` (~${Math.round(kb)} KB)`;
  const mb = kb / 1024;
  if (mb < 1024) return ` (~${mb.toFixed(1)} MB)`;
  const gb = mb / 1024;
  return ` (~${gb.toFixed(2)} GB)`;
}

function estimateAudioBytes(
  durationSeconds: number,
  bitrateKbps: number,
  includeArtwork: boolean
): number {
  if (!durationSeconds || durationSeconds <= 0) return 0;
  const audioBytes = Math.round(((bitrateKbps * 1000) / 8) * durationSeconds);
  return audioBytes + (includeArtwork ? 200_000 : 0);
}

function getStatusText(task: DownloadTask): string {
  switch (task.status) {
    case 'pending':
      return 'Chờ chọn để tải';
    case 'queued':
      return 'Đang chờ trong hàng đợi...';
    case 'downloading':
      return task.stageText || `Đang tải ${task.progress.toFixed(1)}%`;
    case 'merging':
      return task.stageText || 'Đang xử lý & ghép FFmpeg...';
    case 'completed':
      return 'Hoàn tất';
    case 'cancelled':
      return 'Đã huỷ';
    case 'error':
      return task.error || 'Tải xuống thất bại';
  }
}

function cleanIpcError(err: unknown, fallback: string): string {
  const msg = (err as Error)?.message || '';
  const stripped = msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
  return stripped || fallback;
}

function isSelectableTask(task: DownloadTask): boolean {
  return task.status === 'pending' || task.status === 'error' || task.status === 'cancelled';
}

export default function App() {
  const audio = useMemo(() => createDesktopAudioClient(), []);
  const host = useMemo(() => createDesktopPlatformHost(), []);
  const [activeTab, setActiveTab] = useState<'download' | 'split' | 'join'>('download');
  const [visitedTabs, setVisitedTabs] = useState<Set<'download' | 'split' | 'join'>>(
    () => new Set(['download'])
  );
  const [visualizerSlot, setVisualizerSlot] = useState<HTMLDivElement | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const stored = window.localStorage.getItem('yt-theme');
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
  });
  const [appVersion, setAppVersion] = useState('');
  const [url, setUrl] = useState('');
  const [outputDir, setOutputDir] = useState('');
  const [deps, setDeps] = useState<DependencyStatus | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);

  const [mode, setMode] = useState<DownloadMode>('audio');
  const [videoQuality, setVideoQuality] = useState<string>('1080');
  const [videoFormat, setVideoFormat] = useState<VideoFormat>('mp4');
  const [audioQuality, setAudioQuality] = useState<string>('320');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3');
  const [embedMetadata, setEmbedMetadata] = useState<boolean>(true);
  const [embedArtwork, setEmbedArtwork] = useState<boolean>(false);

  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [taskNameDrafts, setTaskNameDrafts] = useState<Record<string, string>>({});
  const [playingTaskId, setPlayingTaskId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [concurrency, setConcurrency] = useState<number>(2);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [isUpdatingYtDlp, setIsUpdatingYtDlp] = useState(false);
  const [proxyUrl, setProxyUrl] = useState('');
  const [proxyDraft, setProxyDraft] = useState('');
  const [showProxyPanel, setShowProxyPanel] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const prevCompletedRef = useRef<Set<string>>(new Set());
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = themeMode;
    window.localStorage.setItem('yt-theme', themeMode);
  }, [themeMode]);

  useEffect(() => {
    const api = window.ytDownloader;
    if (!api) return;

    api.getAppVersion().then(setAppVersion);
    api.getTheme().then(setThemeMode);
    api.getDefaultDir().then(setOutputDir);
    api.checkDependencies().then(setDeps);
    api.getTasks().then(setTasks);
    api.getConcurrency().then(setConcurrency);
    api.getProxy().then((p) => {
      setProxyUrl(p);
      setProxyDraft(p);
    });

    const unsubscribe = api.onQueueUpdated((updatedTasks) => {
      setTasks(updatedTasks);
      setSelectedIds((prev) => {
        const selectableIdSet = new Set(
          updatedTasks.filter(isSelectableTask).map((t) => t.id)
        );
        const next = new Set<string>();
        for (const id of prev) {
          if (selectableIdSet.has(id)) next.add(id);
        }
        return next;
      });

      for (const task of updatedTasks) {
        if (task.status === 'completed' && !prevCompletedRef.current.has(task.id)) {
          prevCompletedRef.current.add(task.id);
          setLiveAnnouncement(`Đã tải xong: ${task.title}`);
        }
      }
    });

    return unsubscribe;
  }, []);

  const handleAnalyze = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;

    setIsAnalyzing(true);
    setAnalyzeError(null);
    try {
      const info = await window.ytDownloader.getVideoInfo(trimmed);
      setVideoInfo(info);
      if (info.platform === 'tiktok') {
        setVideoQuality('best');
      } else if (info.availableHeights.length > 0) {
        const preferred = info.availableHeights.includes(1080)
          ? '1080'
          : String(info.availableHeights[0]);
        setVideoQuality(preferred);
      } else {
        setVideoQuality('best');
      }
    } catch (err) {
      setAnalyzeError(
        cleanIpcError(err, 'Không thể phân tích đường dẫn YouTube, TikTok hoặc Facebook.')
      );
      setVideoInfo(null);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSelectDirectory = async () => {
    const selected = await window.ytDownloader.selectDirectory(outputDir);
    if (selected) {
      setOutputDir(selected);
    }
  };

  const handleEnqueue = async () => {
    if (!videoInfo || !outputDir) return;

    const created = await window.ytDownloader.enqueueDownload({
      url: videoInfo.url,
      platform: videoInfo.platform,
      isVertical: videoInfo.isVertical,
      title: videoInfo.title,
      customFileName: '',
      thumbnail: videoInfo.thumbnail,
      uploader: videoInfo.uploader,
      durationString: videoInfo.durationString,
      mode,
      quality: mode === 'video' ? videoQuality : audioQuality,
      format: mode === 'video' ? videoFormat : audioFormat,
      outputDir,
      embedMetadata,
      embedArtwork,
    });

    setSelectedIds((prev) => new Set(prev).add(created.id));
  };

  const commitTaskRename = async (task: DownloadTask) => {
    const draft = taskNameDrafts[task.id];
    if (draft === undefined) return;
    const trimmed = draft.trim();
    setTaskNameDrafts((prev) => {
      const next = { ...prev };
      delete next[task.id];
      return next;
    });
    if (trimmed !== (task.customFileName || task.title).trim()) {
      await window.ytDownloader.renameDownload(task.id, trimmed);
    }
  };

  const flushTaskRenames = async (taskIds: string[]) => {
    for (const id of taskIds) {
      const draft = taskNameDrafts[id];
      if (draft === undefined) continue;
      const task = tasks.find((t) => t.id === id);
      if (task) {
        await commitTaskRename(task);
      }
    }
  };

  const selectableTasks = tasks.filter(isSelectableTask);
  const selectedCount = selectableTasks.filter((t) => selectedIds.has(t.id)).length;
  const allSelectableChecked =
    selectableTasks.length > 0 && selectedCount === selectableTasks.length;

  const toggleSelectTask = (taskId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allSelectableChecked) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableTasks.map((t) => t.id)));
    }
  };

  const handleStartSelected = async () => {
    const idsToStart = selectableTasks
      .filter((t) => selectedIds.has(t.id))
      .map((t) => t.id);
    if (idsToStart.length === 0) return;
    await flushTaskRenames(idsToStart);
    await window.ytDownloader.startDownloads(idsToStart);
  };

  const handleChangeTheme = async (next: ThemeMode) => {
    setThemeMode(next);
    await window.ytDownloader.setTheme(next);
  };

  const handleConcurrencyChange = async (value: number) => {
    const updated = await window.ytDownloader.setConcurrency(value);
    setConcurrency(updated);
  };

  const handleSaveProxy = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await window.ytDownloader.setProxy(proxyDraft);
    setProxyUrl(saved);
    setProxyDraft(saved);
    setShowProxyPanel(false);
    setUpdateMessage({
      type: 'success',
      text: saved ? `Đã bật Proxy: ${saved}` : 'Đã tắt Proxy',
    });
  };

  const handleClearProxy = async () => {
    const saved = await window.ytDownloader.setProxy('');
    setProxyUrl(saved);
    setProxyDraft('');
    setShowProxyPanel(false);
    setUpdateMessage({
      type: 'success',
      text: 'Đã tắt Proxy',
    });
  };

  const handleClearUrl = () => {
    setUrl('');
    setAnalyzeError(null);
    urlInputRef.current?.focus();
  };

  const detectedInputPlatform = detectUrlPlatform(url);

  const handleRefreshDeps = async () => {
    const status = await window.ytDownloader.checkDependencies();
    setDeps(status);
  };

  const handleUpdateYtDlp = async () => {
    setIsUpdatingYtDlp(true);
    setUpdateMessage(null);
    try {
      const result = await window.ytDownloader.updateYtDlp();
      const status = await window.ytDownloader.checkDependencies();
      setDeps(status);
      setUpdateMessage({
        type: 'success',
        text: result.updated
          ? `Đã cập nhật yt-dlp lên ${result.currentVersion}`
          : `yt-dlp đã ở bản mới nhất (${result.currentVersion})`,
      });
    } catch (err) {
      setUpdateMessage({
        type: 'error',
        text: (err as Error).message || 'Cập nhật yt-dlp thất bại.',
      });
    } finally {
      setIsUpdatingYtDlp(false);
    }
  };

  const getSourceLabel = (source: DependencyStatus['ytDlpSource']) => {
    if (source === 'updated') return 'Đã cập nhật';
    if (source === 'bundled') return 'Tích hợp';
    if (source === 'system') return 'Hệ thống';
    return 'Chưa có';
  };

  const hasFinishedTasks = tasks.some(
    (t) => t.status === 'completed' || t.status === 'error' || t.status === 'cancelled'
  );

  const isMac = (window.ytDownloader?.platform ?? 'darwin') === 'darwin';
  const openInFolderLabel = isMac ? 'Mở trong Finder' : 'Mở trong File Explorer';

  const handleSelectTab = (tab: 'download' | 'split' | 'join') => {
    setActiveTab(tab);
    setVisitedTabs((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);
      return next;
    });
  };

  return (
    <div className="app-shell">
      <header className={`titlebar ${isMac ? '' : 'is-non-mac'}`}>
        <div className="titlebar-title">
          <span className="titlebar-badge">
            <Youtube size={18} />
          </span>
          <span>Media Downloader</span>
          {appVersion && <span className="version-badge">v{appVersion}</span>}
        </div>

        <div className="titlebar-actions">
          <div className="theme-switcher" role="group" aria-label="Giao diện sáng / tối">
            <button
              type="button"
              className={`theme-btn ${themeMode === 'light' ? 'active' : ''}`}
              onClick={() => void handleChangeTheme('light')}
              title="Giao diện Sáng (Light)"
              aria-label="Giao diện Sáng"
              aria-pressed={themeMode === 'light'}
            >
              <Sun size={13} />
            </button>
            <button
              type="button"
              className={`theme-btn ${themeMode === 'dark' ? 'active' : ''}`}
              onClick={() => void handleChangeTheme('dark')}
              title="Giao diện Tối (Dark)"
              aria-label="Giao diện Tối"
              aria-pressed={themeMode === 'dark'}
            >
              <Moon size={13} />
            </button>
            <button
              type="button"
              className={`theme-btn ${themeMode === 'system' ? 'active' : ''}`}
              onClick={() => void handleChangeTheme('system')}
              title="Theo hệ thống (System)"
              aria-label="Theo hệ thống"
              aria-pressed={themeMode === 'system'}
            >
              <Monitor size={13} />
            </button>
          </div>

          <div className="titlebar-dir">
            <button
              type="button"
              className="dir-btn"
              onClick={handleSelectDirectory}
              title={outputDir || 'Chọn thư mục lưu'}
            >
              <FolderOpen size={14} />
              <span className="dir-path">{outputDir || 'Chọn thư mục lưu...'}</span>
            </button>
          </div>
        </div>
      </header>

      <nav className="app-tabs" role="tablist" aria-label="Chức năng ứng dụng">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'download'}
          className={`app-tab-btn ${activeTab === 'download' ? 'active' : ''}`}
          onClick={() => handleSelectTab('download')}
        >
          <Download size={15} />
          Tải xuống
          {tasks.some((t) => t.status === 'downloading' || t.status === 'merging') && (
            <span className="tab-live-dot" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'split'}
          className={`app-tab-btn ${activeTab === 'split' ? 'active' : ''}`}
          onClick={() => handleSelectTab('split')}
        >
          <Scissors size={15} />
          Cắt MP3
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'join'}
          className={`app-tab-btn ${activeTab === 'join' ? 'active' : ''}`}
          onClick={() => handleSelectTab('join')}
        >
          <Layers size={15} />
          Ghép MP3
        </button>
        <div className="tabs-visualizer-slot" ref={setVisualizerSlot} />
      </nav>

      <main className="main-content">
        <div className="tab-panel" hidden={activeTab !== 'split'}>
          {visitedTabs.has('split') && (
            <ErrorBoundary title="Không thể hiển thị tab Cắt MP3">
              <SplitMp3Tab
                defaultInputDir={outputDir}
                hasFfmpeg={Boolean(deps?.ffmpegPath)}
                visualizerSlot={visualizerSlot}
                audio={audio}
                host={host}
              />
            </ErrorBoundary>
          )}
        </div>

        <div className="tab-panel" hidden={activeTab !== 'join'}>
          {visitedTabs.has('join') && (
            <ErrorBoundary title="Không thể hiển thị tab Ghép MP3">
              <JoinMp3Tab
                outputDir={outputDir}
                hasFfmpeg={Boolean(deps?.ffmpegPath)}
                audio={audio}
                host={host}
              />
            </ErrorBoundary>
          )}
        </div>

        <div className="tab-panel" hidden={activeTab !== 'download'}>
        <ErrorBoundary title="Không thể hiển thị tab Tải xuống">
        {deps && (!deps.ytDlpPath || !deps.ffmpegPath) && (
          <div className="dep-banner" role="alert">
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ flex: 1 }}>
              <strong>Thiếu công cụ hỗ trợ:</strong>{' '}
              {!deps.ytDlpPath && (
                <span>
                  Chưa tìm thấy <code>yt-dlp</code> (cài bằng <code>brew install yt-dlp</code>).{' '}
                </span>
              )}
              {!deps.ffmpegPath && (
                <span>
                  Chưa tìm thấy <code>ffmpeg</code> (cài bằng <code>brew install ffmpeg</code>).
                </span>
              )}
            </div>
            <button type="button" className="btn-ghost" onClick={handleRefreshDeps}>
              <RefreshCw size={14} /> Kiểm tra lại
            </button>
          </div>
        )}

        <section className="card">
          <form className="url-form" onSubmit={handleAnalyze}>
            <div className="url-input-wrap">
              <span className="url-input-icon">
                <Link2 size={17} />
              </span>
              <input
                ref={urlInputRef}
                type="url"
                className={`url-input ${
                  detectedInputPlatform
                    ? 'has-badge-and-clear'
                    : url
                      ? 'has-clear'
                      : ''
                }`}
                placeholder="Dán link YouTube, TikTok hoặc Facebook vào đây..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={isAnalyzing}
                required
              />
              {(detectedInputPlatform || url) && (
                <div className="url-input-right">
                  {detectedInputPlatform && (
                    <span className={`input-platform-badge platform-${detectedInputPlatform}`}>
                      {getPlatformLabel(detectedInputPlatform)}
                    </span>
                  )}
                  {url && !isAnalyzing && (
                    <button
                      type="button"
                      className="url-clear-btn"
                      onClick={handleClearUrl}
                      title="Xoá đường dẫn"
                      aria-label="Xoá đường dẫn"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isAnalyzing || !url.trim()}
            >
              {isAnalyzing ? (
                <>
                  <Loader2 size={16} className="spin" />
                  Đang phân tích...
                </>
              ) : (
                <>
                  <Search size={16} />
                  Phân tích
                </>
              )}
            </button>
          </form>

          <div className="supported-hint">
            <span>Hỗ trợ:</span>
            <span className="supported-pill platform-youtube">YouTube / Shorts</span>
            <span className="supported-pill platform-tiktok">TikTok (Không Watermark)</span>
            <span className="supported-pill platform-facebook">Facebook / Reels</span>
          </div>

          {analyzeError && (
            <div className="error-msg" role="alert">
              <AlertTriangle size={15} />
              <span>{analyzeError}</span>
            </div>
          )}
        </section>

        {videoInfo && (
          <section className="card preview-card">
            <div className={`preview-thumb-wrap ${videoInfo.isVertical ? 'is-vertical' : ''}`}>
              {videoInfo.thumbnail && (
                <img
                  src={videoInfo.thumbnail}
                  alt={videoInfo.title}
                  className="preview-thumb"
                />
              )}
              <span className="preview-duration">{videoInfo.durationString}</span>
            </div>

            <div className="preview-meta">
              <h2 title={videoInfo.title}>{videoInfo.title}</h2>
              <div className="preview-uploader-row">
                <span className={`platform-tag platform-${videoInfo.platform}`}>
                  {getPlatformLabel(videoInfo.platform)}
                </span>
                <span>{videoInfo.uploader}</span>
              </div>

              <div className="controls-grid">
                <div className="control-group">
                  <span className="control-label">Chế độ</span>
                  <div className="segmented" role="tablist" aria-label="Chế độ tải">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'audio'}
                      className={`segmented-btn ${mode === 'audio' ? 'active' : ''}`}
                      onClick={() => setMode('audio')}
                    >
                      <Music size={15} />
                      Audio
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'video'}
                      className={`segmented-btn ${mode === 'video' ? 'active' : ''}`}
                      onClick={() => setMode('video')}
                    >
                      <Film size={15} />
                      Video
                    </button>
                  </div>
                </div>

                {mode === 'video' ? (
                  <>
                    <div className="control-group">
                      <label className="control-label" htmlFor="video-quality">
                        Chất lượng
                      </label>
                      <select
                        id="video-quality"
                        className="select-input"
                        value={videoQuality}
                        onChange={(e) => setVideoQuality(e.target.value)}
                      >
                        <option value="best">
                          {videoInfo.platform === 'tiktok'
                            ? 'Tốt nhất (Không Watermark)'
                            : 'Tốt nhất'}
                          {formatEstimatedSize(videoInfo.estimatedSizes?.best)}
                        </option>
                        {videoInfo.availableHeights.map((h) => (
                          <option key={h} value={String(h)}>
                            {formatQualityLabel(h)}
                            {formatEstimatedSize(videoInfo.estimatedSizes?.[String(h)])}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="control-group">
                      <label className="control-label" htmlFor="video-format">
                        Định dạng
                      </label>
                      <select
                        id="video-format"
                        className="select-input"
                        value={videoFormat}
                        onChange={(e) => setVideoFormat(e.target.value as VideoFormat)}
                      >
                        <option value="mp4">MP4</option>
                        <option value="mkv">MKV</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="control-group">
                      <label className="control-label" htmlFor="audio-quality">
                        Bitrate
                      </label>
                      <select
                        id="audio-quality"
                        className="select-input"
                        value={audioQuality}
                        onChange={(e) => setAudioQuality(e.target.value)}
                      >
                        <option value="320">
                          320 kbps (Cao nhất)
                          {formatEstimatedSize(
                            estimateAudioBytes(videoInfo.duration, 320, embedArtwork)
                          )}
                        </option>
                        <option value="192">
                          192 kbps (Chuẩn)
                          {formatEstimatedSize(
                            estimateAudioBytes(videoInfo.duration, 192, embedArtwork)
                          )}
                        </option>
                        <option value="128">
                          128 kbps (Nhẹ)
                          {formatEstimatedSize(
                            estimateAudioBytes(videoInfo.duration, 128, embedArtwork)
                          )}
                        </option>
                      </select>
                    </div>

                    <div className="control-group">
                      <label className="control-label" htmlFor="audio-format">
                        Định dạng
                      </label>
                      <select
                        id="audio-format"
                        className="select-input"
                        value={audioFormat}
                        onChange={(e) => setAudioFormat(e.target.value as AudioFormat)}
                      >
                        <option value="mp3">MP3</option>
                        <option value="m4a">M4A</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="download-action">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleEnqueue}
                    disabled={!outputDir || !deps?.ytDlpPath}
                  >
                    <Download size={16} />
                    Thêm vào hàng đợi
                  </button>
                </div>
              </div>

              <div className="options-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={embedMetadata}
                    onChange={(e) => setEmbedMetadata(e.target.checked)}
                  />
                  <span>Nhúng Metadata & Chapters (Tiêu đề, kênh, danh sách bài)</span>
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={embedArtwork}
                    onChange={(e) => setEmbedArtwork(e.target.checked)}
                    disabled={!deps?.ffmpegPath}
                  />
                  <span>Nhúng Artwork (Ảnh bìa từ thumbnail)</span>
                </label>
              </div>
            </div>
          </section>
        )}

        <section className="card" style={{ flex: 1 }}>
          <div className="queue-header">
            <div className="queue-header-left">
              <h3 className="queue-title">
                Hàng đợi tải xuống
                <span className="queue-count">{tasks.length}</span>
              </h3>

              {selectableTasks.length > 0 && (
                <label className="checkbox-label select-all-label">
                  <input
                    type="checkbox"
                    checked={allSelectableChecked}
                    onChange={toggleSelectAll}
                  />
                  <span>Chọn tất cả ({selectableTasks.length})</span>
                </label>
              )}
            </div>

            <div className="queue-header-actions">
              <label className="concurrency-control" title="Số video tải cùng lúc">
                <span>Song song:</span>
                <select
                  className="select-compact"
                  value={concurrency}
                  onChange={(e) => handleConcurrencyChange(Number(e.target.value))}
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                </select>
              </label>

              {selectableTasks.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-compact"
                  onClick={handleStartSelected}
                  disabled={selectedCount === 0}
                >
                  <Download size={14} />
                  Tải đã chọn ({selectedCount})
                </button>
              )}

              {hasFinishedTasks && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => window.ytDownloader.clearFinished()}
                >
                  <Trash2 size={14} /> Dọn dẹp
                </button>
              )}
            </div>
          </div>

          {tasks.length === 0 ? (
            <div className="queue-empty">
              Chưa có mục nào trong hàng đợi. Hãy dán link YouTube hoặc TikTok ở trên để thêm vào hàng đợi.
            </div>
          ) : (
            <div className="queue-list">
              {tasks.map((task) => {
                const selectable = isSelectableTask(task);
                const checked = selectable && selectedIds.has(task.id);
                const isIndeterminate = task.status === 'merging';
                const progressClass = [
                  'task-progress',
                  task.status === 'completed' ? 'is-completed' : '',
                  task.status === 'merging' ? 'is-merging' : '',
                  task.status === 'error' ? 'is-error' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <article
                    key={task.id}
                    className={`task-item ${checked ? 'is-selected' : ''}`}
                  >
                    <input
                      type="checkbox"
                      className="task-checkbox"
                      checked={checked}
                      disabled={!selectable}
                      onChange={() => toggleSelectTask(task.id)}
                      aria-label={`Chọn tải ${task.title}`}
                    />

                    {task.thumbnail ? (
                      <img src={task.thumbnail} alt="" className="task-thumb" />
                    ) : (
                      <div className="task-thumb" />
                    )}

                    <div className="task-body">
                      <div className="task-top">
                        <span className={`platform-tag platform-${task.platform}`}>
                          {getPlatformLabel(task.platform)}
                        </span>
                        {selectable ? (
                          <input
                            type="text"
                            className="task-title-input"
                            value={taskNameDrafts[task.id] ?? task.title}
                            onChange={(e) =>
                              setTaskNameDrafts((prev) => ({
                                ...prev,
                                [task.id]: e.target.value,
                              }))
                            }
                            onBlur={() => void commitTaskRename(task)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                setTaskNameDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[task.id];
                                  return next;
                                });
                                e.currentTarget.blur();
                              }
                            }}
                            title="Bấm để chỉnh tên file lưu (nhấn Enter hoặc bấm ra ngoài để áp dụng)"
                            aria-label={`Tên file lưu cho ${task.title}`}
                          />
                        ) : (
                          <span className="task-title" title={task.title}>
                            {task.title}
                          </span>
                        )}
                        <span className="task-pill">
                          {task.mode === 'video'
                            ? `${task.quality === 'best' ? 'BEST' : `${task.quality}P`} · ${task.format}`
                            : `${task.quality}K · ${task.format}`}
                        </span>
                      </div>

                      <progress
                        className={progressClass}
                        max={100}
                        value={isIndeterminate ? undefined : task.progress}
                        aria-label={`Tiến trình tải ${task.title}`}
                      />

                      <div className="task-stats">
                        <span
                          className={
                            task.status === 'completed'
                              ? 'status-completed'
                              : task.status === 'error'
                                ? 'status-error'
                                : task.status === 'merging'
                                  ? 'status-merging'
                                  : ''
                          }
                        >
                          {getStatusText(task)}
                        </span>

                        <span>
                          {task.status === 'downloading' &&
                            [task.fileSize, task.speed, task.eta ? `ETA ${task.eta}` : '']
                              .filter(Boolean)
                              .join(' • ')}
                          {task.status === 'completed' && task.fileSize}
                        </span>
                      </div>
                    </div>

                    <div className="task-actions">
                      {task.status === 'pending' && (
                        <button
                          type="button"
                          className="btn-ghost"
                          title="Tải ngay mục này"
                          aria-label={`Tải ngay ${task.title}`}
                          onClick={async () => {
                            await flushTaskRenames([task.id]);
                            await window.ytDownloader.startDownloads([task.id]);
                          }}
                        >
                          <Download size={14} />
                        </button>
                      )}

                      {task.status === 'completed' && (
                        <>
                          {task.filePath && (
                            <button
                              type="button"
                              className={`btn-ghost ${playingTaskId === task.id ? 'row-playing-btn' : ''}`}
                              title={
                                playingTaskId === task.id
                                  ? 'Dừng phát'
                                  : task.mode === 'audio'
                                    ? 'Phát âm thanh'
                                    : 'Phát video'
                              }
                              aria-label={
                                playingTaskId === task.id
                                  ? `Dừng phát ${task.title}`
                                  : `Phát ${task.title}`
                              }
                              onClick={() =>
                                setPlayingTaskId((prev) => (prev === task.id ? null : task.id))
                              }
                            >
                              {playingTaskId === task.id ? (
                                <Square size={13} fill="currentColor" />
                              ) : (
                                <Play size={14} />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-ghost"
                            title={openInFolderLabel}
                            aria-label={openInFolderLabel}
                            onClick={() =>
                              task.filePath
                                ? window.ytDownloader.showInFinder(task.filePath)
                                : window.ytDownloader.openPath(task.outputDir)
                            }
                          >
                            <FolderOpen size={15} style={{ color: 'var(--success)' }} />
                          </button>
                        </>
                      )}

                      {(task.status === 'queued' ||
                        task.status === 'downloading' ||
                        task.status === 'merging') && (
                        <button
                          type="button"
                          className="btn-ghost"
                          title="Huỷ tải"
                          onClick={() => window.ytDownloader.cancelDownload(task.id)}
                        >
                          <X size={16} />
                        </button>
                      )}

                      {(task.status === 'error' || task.status === 'cancelled') && (
                        <button
                          type="button"
                          className="btn-ghost"
                          title="Thử lại"
                          onClick={async () => {
                            await flushTaskRenames([task.id]);
                            await window.ytDownloader.retryDownload(task.id);
                          }}
                        >
                          <RefreshCw size={15} />
                        </button>
                      )}

                      {(task.status === 'pending' ||
                        task.status === 'completed' ||
                        task.status === 'error' ||
                        task.status === 'cancelled') && (
                        <button
                          type="button"
                          className="btn-ghost"
                          title="Xoá khỏi danh sách"
                          onClick={() => {
                            if (playingTaskId === task.id) setPlayingTaskId(null);
                            window.ytDownloader.removeDownload(task.id);
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>

                    {playingTaskId === task.id && task.status === 'completed' && task.filePath && (
                      <div className="task-inline-player">
                        {task.mode === 'audio' ? (
                          <audio
                            key={task.filePath}
                            className="task-audio-player"
                            controls
                            autoPlay
                            src={`media-file://local?path=${encodeURIComponent(task.filePath)}`}
                            onEnded={() => setPlayingTaskId(null)}
                          />
                        ) : (
                          <video
                            key={task.filePath}
                            className="task-video-player"
                            controls
                            autoPlay
                            playsInline
                            src={`media-file://local?path=${encodeURIComponent(task.filePath)}`}
                            onEnded={() => setPlayingTaskId(null)}
                          />
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        </ErrorBoundary>
        </div>
      </main>

      {showProxyPanel && (
        <form className="proxy-bar" onSubmit={handleSaveProxy}>
          <Globe size={15} style={{ flexShrink: 0, color: 'var(--text-secondary)' }} />
          <input
            type="text"
            className="proxy-input"
            placeholder="Ví dụ: http://127.0.0.1:7890 hoặc socks5h://127.0.0.1:1080"
            value={proxyDraft}
            onChange={(e) => setProxyDraft(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-compact">
            Lưu
          </button>
          {proxyUrl && (
            <button type="button" className="btn-ghost" onClick={handleClearProxy}>
              Tắt Proxy
            </button>
          )}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setShowProxyPanel(false)}
            aria-label="Đóng cài đặt Proxy"
          >
            <X size={14} />
          </button>
        </form>
      )}

      <footer className="statusbar">
        <div className="statusbar-left">
          <span className="status-chip">
            yt-dlp: <strong>{deps?.ytDlpVersion || 'Chưa có'}</strong>
            {deps?.ytDlpSource && ` (${getSourceLabel(deps.ytDlpSource)})`}
          </span>
          <span className="status-chip">
            FFmpeg: <strong>{deps?.ffmpegPath ? getSourceLabel(deps.ffmpegSource) : 'Chưa có'}</strong>
          </span>
          {updateMessage && (
            <span
              className={`status-feedback ${updateMessage.type === 'error' ? 'is-error' : 'is-success'}`}
              role="status"
            >
              {updateMessage.text}
            </span>
          )}
        </div>

        <div className="statusbar-actions">
          <button
            type="button"
            className={`btn-ghost status-update-btn ${proxyUrl ? 'proxy-active' : ''}`}
            onClick={() => {
              setProxyDraft(proxyUrl);
              setShowProxyPanel((prev) => !prev);
            }}
            title={proxyUrl ? `Đang dùng Proxy: ${proxyUrl}` : 'Cấu hình Proxy (HTTP / SOCKS5h)'}
          >
            <Globe size={13} />
            {proxyUrl ? 'Proxy: Bật' : 'Proxy'}
          </button>

          <button
            type="button"
            className="btn-ghost status-update-btn"
            onClick={handleUpdateYtDlp}
            disabled={isUpdatingYtDlp}
          >
            {isUpdatingYtDlp ? (
              <>
                <Loader2 size={13} className="spin" />
                Đang cập nhật yt-dlp...
              </>
            ) : (
              <>
                <RefreshCw size={13} />
                Cập nhật yt-dlp
              </>
            )}
          </button>
        </div>
      </footer>

      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>
    </div>
  );
}
