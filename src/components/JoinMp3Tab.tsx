import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FolderOpen,
  Layers,
  Loader2,
  Music,
  Trash2,
} from 'lucide-react';
import type { AudioFileInfo } from '../types';
import type { AudioClient, PlatformHost } from '../audioClient';

interface JoinMp3TabProps {
  outputDir: string;
  hasFfmpeg: boolean;
  audio: AudioClient;
  host: PlatformHost;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function cleanError(err: unknown, fallback: string): string {
  const msg = (err as Error)?.message || '';
  const stripped = msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim();
  return stripped || fallback;
}

export default function JoinMp3Tab({ outputDir, hasFfmpeg, audio, host }: JoinMp3TabProps) {
  const [files, setFiles] = useState<AudioFileInfo[]>([]);
  const [outputFileName, setOutputFileName] = useState('merged_audio.mp3');
  const [joinMode, setJoinMode] = useState<'fast' | 'normalize'>('fast');
  const [gapSeconds, setGapSeconds] = useState<number>(0);

  const [isJoining, setIsJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [outputPath, setOutputPath] = useState<string | null>(null);

  const handleAddFiles = async () => {
    setErrorMsg(null);
    setOutputPath(null);
    try {
      const pickedPaths = await host.pickAudioFiles(true);
      if (pickedPaths.length === 0) return;
      const picked = await Promise.all(pickedPaths.map((filePath) => audio.probe(filePath)));
      if (picked.length === 0) return;
      setFiles((prev) => [...prev, ...picked]);
    } catch (err) {
      setErrorMsg(cleanError(err, 'Không thể chọn file MP3.'));
    }
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= files.length) return;
    setFiles((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeItem = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleJoin = async () => {
    if (files.length < 2 || !outputDir) return;
    setIsJoining(true);
    setErrorMsg(null);
    setOutputPath(null);
    try {
      const resultPath = await audio.join(
        files.map((file) => file.filePath),
        {
          outputDir,
          outputFileName: outputFileName.trim() || 'merged_audio.mp3',
          mode: gapSeconds > 0 ? 'normalize' : joinMode,
          gapSeconds,
        }
      );
      setOutputPath(resultPath);
    } catch (err) {
      setErrorMsg(cleanError(err, 'Ghép file MP3 thất bại.'));
    } finally {
      setIsJoining(false);
    }
  };

  const isMac = (host.platform ?? 'darwin') === 'darwin';
  const openInFolderLabel = isMac ? 'Mở trong Finder' : 'Mở trong File Explorer';

  const totalDuration =
    files.reduce((acc, f) => acc + f.duration, 0) +
    (files.length > 1 ? (files.length - 1) * gapSeconds : 0);

  return (
    <div className="tool-stack">
      <section className="card">
        <div className="tool-header">
          <div>
            <h2 className="tool-title">Ghép nhiều file MP3 thành 1 file</h2>
            <p className="tool-subtitle">
              Chọn từ 2 file MP3 trở lên, sắp xếp thứ tự rồi ghép nhanh không giảm chất lượng hoặc chèn khoảng lặng.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-compact"
            onClick={handleAddFiles}
            disabled={!hasFfmpeg}
          >
            <FolderOpen size={15} />
            Thêm file MP3
          </button>
        </div>

        {files.length === 0 ? (
          <div className="queue-empty">
            Chưa có file MP3 nào. Bấm <strong>Thêm file MP3</strong> để chọn các file cần ghép.
          </div>
        ) : (
          <>
            <div className="join-list">
              {files.map((file, idx) => (
                <div key={`${file.filePath}-${idx}`} className="join-item">
                  <span className="join-index">{idx + 1}</span>
                  <Music size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span className="join-name" title={file.filePath}>
                    {file.fileName}
                  </span>
                  <span className="task-pill">{formatTime(file.duration)}</span>
                  <span className="task-pill">{formatSize(file.sizeBytes)}</span>

                  <div className="join-item-actions">
                    <button
                      type="button"
                      className="btn-ghost"
                      title="Đưa lên"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      title="Đưa xuống"
                      disabled={idx === files.length - 1}
                      onClick={() => moveItem(idx, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      title="Xoá khỏi danh sách"
                      onClick={() => removeItem(idx)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="join-summary">
              Tổng cộng: <strong>{files.length}</strong> file • Thời lượng dự kiến:{' '}
              <strong>{formatTime(totalDuration)}</strong>
            </div>
          </>
        )}
      </section>

      {files.length > 0 && (
        <section className="card">
          <div className="controls-grid">
            <div className="control-group" style={{ flex: 1, minWidth: 180 }}>
              <label className="control-label" htmlFor="join-output-name">
                Tên file đầu ra
              </label>
              <input
                id="join-output-name"
                type="text"
                className="text-input"
                value={outputFileName}
                onChange={(e) => setOutputFileName(e.target.value)}
              />
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="join-mode">
                Chế độ ghép
              </label>
              <select
                id="join-mode"
                className="select-input"
                value={gapSeconds > 0 ? 'normalize' : joinMode}
                onChange={(e) => setJoinMode(e.target.value as 'fast' | 'normalize')}
                disabled={gapSeconds > 0}
              >
                <option value="fast">Nhanh (Giữ nguyên chất lượng)</option>
                <option value="normalize">Chuẩn hoá (An toàn khác bitrate)</option>
              </select>
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="join-gap">
                Khoảng lặng giữa bài
              </label>
              <select
                id="join-gap"
                className="select-input"
                value={gapSeconds}
                onChange={(e) => setGapSeconds(Number(e.target.value))}
              >
                <option value={0}>Không chèn (0s)</option>
                <option value={1}>1 giây</option>
                <option value={2}>2 giây</option>
                <option value={3}>3 giây</option>
              </select>
            </div>

            <div className="download-action">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleJoin}
                disabled={isJoining || files.length < 2 || !outputDir}
              >
                {isJoining ? (
                  <>
                    <Loader2 size={16} className="spin" />
                    Đang ghép...
                  </>
                ) : (
                  <>
                    <Layers size={16} />
                    Ghép {files.length} file MP3
                  </>
                )}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="error-msg" role="alert">
              <AlertTriangle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {outputPath && (
            <div className="success-banner" role="status">
              <CheckCircle2 size={16} style={{ color: 'var(--success)', flexShrink: 0 }} />
              <span>Đã ghép thành công file MP3!</span>
              <button
                type="button"
                className="btn-ghost"
                title={openInFolderLabel}
                aria-label={openInFolderLabel}
                onClick={() => host.reveal(outputPath)}
              >
                <FolderOpen size={14} />
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
