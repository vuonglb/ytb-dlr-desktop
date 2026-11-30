import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  GitMerge,
  Info,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AudioFileInfo,
  ConflictMode,
  DetectMethod,
  EqPreset,
  SuggestedSegment,
  UsedDetectMethod,
  VoiceFilterMode,
  VolumeMode,
} from '../types';

const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const EQ_PRESET_GAINS: Record<EqPreset, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  acoustic: [5, 5, 4, 1, 2, 2, 3, 4, 3, 2],
  classical: [5, 4, 3, 2, -2, -2, 0, 2, 3, 4],
  dance: [4, 7, 5, 0, 2, 4, 5, 4, 3, 0],
  deep: [5, 4, 2, 1, 3, 2, 1, -2, -3, -4],
  electronic: [4.5, 4, 1.5, 0, -2, 2, 1, 1.5, 4, 5],
  'hip-hop': [5, 4.5, 1.5, 3, -1, -1, 1.5, -1, 2, 3],
  'increase-bass': [6, 5, 4, 2, 1, 0, 0, 0, 0, 0],
  'increase-treble': [0, 0, 0, 0, 0, 1, 2, 4, 5, 6],
  'increase-vocals': [-2, -3, -3, 1, 4, 4, 3, 2, 0, -2],
  jazz: [4, 3, 1, 2, -2, -2, 0, 1, 3, 4],
  latin: [4.5, 3, 0, 0, -2, -2, -2, 0, 3, 4.5],
  loudness: [6, 4, 0, 0, -2, 0, -1, -5, 5, 1],
  lounge: [-3, -1.5, 0, 1.5, 4, 1.5, 0, -1.5, 2, 1],
  piano: [3, 2, 0, 3, 3, 1.5, 3.5, 4.5, 3, 3.5],
  pop: [-1.5, -1, 0, 2, 4, 4, 2, 0, -1, -1.5],
  'r-and-b': [3, 7, 5.5, 1.5, -2, -1.5, 2, 3, 3, 4],
  'reduce-bass': [-6, -5, -4, -2, -1, 0, 0, 0, 0, 0],
  'reduce-treble': [0, 0, 0, 0, 0, -1, -2, -4, -5, -6],
  rock: [5, 4, 3, 1.5, -0.5, -1, 0.5, 2.5, 3.5, 4.5],
  'small-speakers': [5.5, 4.5, 3.5, 2.5, 1, 0, -1, -2.5, -3.5, -4.5],
  'spoken-word': [-3.5, -0.5, 0, 1, 3.5, 4.5, 4.5, 4, 2, 0],
};

const EQ_DESCRIPTIONS: Record<EqPreset, string> = {
  flat: 'Giữ nguyên âm thanh gốc',
  acoustic: 'Ấm áp, tôn tiếng đàn & nhạc cụ mộc',
  classical: 'Cân bằng dải trầm - bổng cho nhạc giao hưởng',
  dance: 'Bass dày & nhịp sôi động',
  deep: 'Âm trầm sâu, dịu nhẹ dải cao',
  electronic: 'Sắc nét dải trầm & dải cao cho nhạc điện tử',
  'hip-hop': 'Nhấn bass & nhịp trống mạnh',
  'increase-bass': 'Tăng cường âm trầm (Bass)',
  'increase-treble': 'Tăng độ sáng & chi tiết dải cao (Treble)',
  'increase-vocals': 'Làm nổi bật giọng hát (Vocal)',
  jazz: 'Êm ái, giàu chi tiết nhạc cụ Jazz',
  latin: 'Tươi sáng, rõ bộ gõ & bass sôi nổi',
  loudness: 'Tăng cảm giác đầy đặn khi nghe âm lượng nhỏ',
  lounge: 'Mềm mại, thư giãn, nhấn dải trung ấm',
  piano: 'Tôn độ vang & độ trong của tiếng Piano',
  pop: 'Nổi bật giọng hát & giai điệu nhạc Pop',
  'r-and-b': 'Bass sâu, mượt mà cho nhạc R&B',
  'reduce-bass': 'Giảm bớt tiếng bass ù/nặng',
  'reduce-treble': 'Làm dịu dải cao gắt/chói tai',
  rock: 'Mạnh mẽ tiếng guitar điện & trống',
  'small-speakers': 'Bù bass cho loa nhỏ / loa laptop',
  'spoken-word': 'Tối ưu độ rõ cho giọng nói / podcast',
};

const EQ_OPTIONS: Array<{ value: EqPreset; label: string }> = [
  { value: 'flat', label: 'Flat (Gốc)' },
  { value: 'acoustic', label: 'Acoustic' },
  { value: 'classical', label: 'Classical' },
  { value: 'dance', label: 'Dance' },
  { value: 'deep', label: 'Deep' },
  { value: 'electronic', label: 'Electronic' },
  { value: 'hip-hop', label: 'Hip-Hop' },
  { value: 'increase-bass', label: 'Increase Bass' },
  { value: 'increase-treble', label: 'Increase Treble' },
  { value: 'increase-vocals', label: 'Increase Vocals' },
  { value: 'jazz', label: 'Jazz' },
  { value: 'latin', label: 'Latin' },
  { value: 'loudness', label: 'Loudness' },
  { value: 'lounge', label: 'Lounge' },
  { value: 'piano', label: 'Piano' },
  { value: 'pop', label: 'Pop' },
  { value: 'r-and-b', label: 'R&B' },
  { value: 'reduce-bass', label: 'Reduce Bass' },
  { value: 'reduce-treble', label: 'Reduce Treble' },
  { value: 'rock', label: 'Rock' },
  { value: 'small-speakers', label: 'Small Speakers' },
  { value: 'spoken-word', label: 'Spoken Word' },
];

const FADE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0, label: '0s (Tắt)' },
  { value: 1, label: '1s' },
  { value: 2, label: '2s' },
  { value: 3, label: '3s' },
];

const SPEED_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0.85, label: '0.85x' },
  { value: 1, label: '1.0x' },
  { value: 1.15, label: '1.15x' },
  { value: 1.25, label: '1.25x' },
];

const VOLUME_OPTIONS: Array<{ value: VolumeMode; label: string }> = [
  { value: 'normal', label: 'Gốc (100%)' },
  { value: 'boost-low', label: '+3 dB (To nhẹ)' },
  { value: 'boost-high', label: '+6 dB (To rõ)' },
  { value: 'soft', label: '-3 dB (Nhỏ nhẹ)' },
  { value: 'normalize', label: 'Chuẩn hoá (-14 LUFS)' },
];

const VOICE_FILTER_OPTIONS: Array<{ value: VoiceFilterMode; label: string }> = [
  { value: 'none', label: 'Tắt' },
  { value: 'denoise', label: 'Khử tạp âm' },
  { value: 'karaoke', label: 'Giảm giọng (Karaoke)' },
  { value: 'radio', label: 'Radio / Cổ điển' },
  { value: 'underwater', label: 'Dưới nước' },
];

interface SplitMp3TabProps {
  defaultInputDir: string;
  hasFfmpeg: boolean;
  visualizerSlot?: HTMLDivElement | null;
}

interface EditableSegment extends SuggestedSegment {
  startText: string;
  endText: string;
  selected: boolean;
  eqPreset: EqPreset;
  fadeInSec: number;
  fadeOutSec: number;
  speed: number;
  volumeMode: VolumeMode;
  voiceFilter: VoiceFilterMode;
  savedPath: string | null;
}

type DragTarget =
  | { kind: 'playhead' }
  | { kind: 'range-start' }
  | { kind: 'range-end' };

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

function parseTime(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number.parseFloat(trimmed);
  }
  const parts = trimmed.split(':').map((p) => Number.parseFloat(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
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

export default function SplitMp3Tab({
  defaultInputDir,
  hasFfmpeg,
  visualizerSlot,
}: SplitMp3TabProps) {
  const [audioFile, setAudioFile] = useState<AudioFileInfo | null>(null);
  const [splitOutputDir, setSplitOutputDir] = useState<string>('');
  const isMac = (window.ytDownloader?.platform ?? 'darwin') === 'darwin';
  const openInFolderLabel = isMac ? 'Mở trong Finder' : 'Mở trong File Explorer';

  useEffect(() => {
    window.ytDownloader
      ?.getDefaultMusicDir()
      .then((dir) => {
        if (dir) setSplitOutputDir(dir);
      })
      .catch(() => {
        if (defaultInputDir) setSplitOutputDir(defaultInputDir);
      });
  }, []);

  useEffect(() => {
    if (!splitOutputDir && defaultInputDir) {
      setSplitOutputDir(defaultInputDir);
    }
  }, [defaultInputDir, splitOutputDir]);

  const handleSelectSplitOutputDir = async () => {
    const selected = await window.ytDownloader.selectDirectory(splitOutputDir || defaultInputDir);
    if (selected) {
      setSplitOutputDir(selected);
    }
  };

  // Audio playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(0);
  const [histogramBars, setHistogramBars] = useState<number[]>([]);
  const stopAtRef = useRef<number | null>(null);

  // Active selection range on the player timeline
  const [rangeStartSec, setRangeStartSec] = useState(0);
  const [rangeEndSec, setRangeEndSec] = useState(30);
  const [rangeStartText, setRangeStartText] = useState('00:00');
  const [rangeEndText, setRangeEndText] = useState('00:30');

  // Auto-detect suggestion options (default: auto cascade Chapters -> Silence -> Min-energy)
  const [detectMethod, setDetectMethod] = useState<DetectMethod>('auto');
  const [noiseDb, setNoiseDb] = useState(-35);
  const [minSilenceSec, setMinSilenceSec] = useState(1.8);
  const [minEnergyRatio, setMinEnergyRatio] = useState(0.3);
  const [minTrackSec, setMinTrackSec] = useState(20);
  const [isDetecting, setIsDetecting] = useState(false);
  const [lastUsedMethod, setLastUsedMethod] = useState<UsedDetectMethod | null>(null);

  // Unified recorded segments table + active editing segment
  const [segments, setSegments] = useState<EditableSegment[]>([]);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [showAdvancedCols, setShowAdvancedCols] = useState(false);

  // Player-level default effects (used for preview & default when adding new segments)
  const [eqPreset, setEqPreset] = useState<EqPreset>('flat');
  const [fadeInSec, setFadeInSec] = useState<number>(0);
  const [fadeOutSec, setFadeOutSec] = useState<number>(0);
  const [speed, setSpeed] = useState<number>(1);
  const [volumeMode, setVolumeMode] = useState<VolumeMode>('normal');
  const [voiceFilter, setVoiceFilter] = useState<VoiceFilterMode>('none');
  const [showEffectTooltip, setShowEffectTooltip] = useState(false);
  const [showMethodTooltip, setShowMethodTooltip] = useState(false);

  // Action feedback
  const [isSplitting, setIsSplitting] = useState(false);
  const [exportingRowId, setExportingRowId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportedFiles, setExportedFiles] = useState<string[]>([]);
  const [pendingConflict, setPendingConflict] = useState<{
    existingFiles: string[];
    targetSegments: EditableSegment[];
    singleRowId: string | null;
  } | null>(null);
  const [pendingMerge, setPendingMerge] = useState<{
    index: number;
    first: EditableSegment;
    second: EditableSegment;
    mergedName: string;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const mergeDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = mergeDialogRef.current;
    if (!dlg) return;
    if (pendingMerge) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [pendingMerge]);

  // Web Audio API graph refs (10-band EQ + voice filters + compressor + gain + analyser)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const voiceHighpassRef = useRef<BiquadFilterNode | null>(null);
  const voiceLowpassRef = useRef<BiquadFilterNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceConnectedRef = useRef<HTMLAudioElement | null>(null);

  const applyEffectsToNodes = (
    preset: EqPreset,
    volMode: VolumeMode,
    vFilter: VoiceFilterMode
  ) => {
    const eqNodes = eqFiltersRef.current;
    const hp = voiceHighpassRef.current;
    const lp = voiceLowpassRef.current;
    const comp = compressorRef.current;
    const gain = gainNodeRef.current;
    if (eqNodes.length !== EQ_FREQUENCIES.length || !hp || !lp || !comp || !gain) return;

    // 1. 10-band EQ
    const gains = EQ_PRESET_GAINS[preset] || EQ_PRESET_GAINS.flat;
    for (let i = 0; i < eqNodes.length; i++) {
      eqNodes[i].gain.value = gains[i];
    }

    // 2. Voice & Noise filter preview
    if (vFilter === 'denoise') {
      hp.frequency.value = 85;
      lp.frequency.value = 13500;
    } else if (vFilter === 'karaoke') {
      hp.frequency.value = 20;
      lp.frequency.value = 20000;
      // Attenuate vocal midrange bands (500Hz - 4kHz) for live preview
      eqNodes[4].gain.value -= 6;
      eqNodes[5].gain.value -= 9;
      eqNodes[6].gain.value -= 9;
      eqNodes[7].gain.value -= 6;
    } else if (vFilter === 'radio') {
      hp.frequency.value = 320;
      lp.frequency.value = 3000;
    } else if (vFilter === 'underwater') {
      hp.frequency.value = 20;
      lp.frequency.value = 500;
    } else {
      hp.frequency.value = 20;
      lp.frequency.value = 20000;
    }

    // 3. Volume & Normalization preview
    if (volMode === 'boost-low') {
      gain.gain.value = 1.41;
      comp.threshold.value = 0;
      comp.ratio.value = 1;
    } else if (volMode === 'boost-high') {
      gain.gain.value = 2.0;
      comp.threshold.value = -6;
      comp.ratio.value = 2;
    } else if (volMode === 'soft') {
      gain.gain.value = 0.71;
      comp.threshold.value = 0;
      comp.ratio.value = 1;
    } else if (volMode === 'normalize') {
      gain.gain.value = 1.25;
      comp.threshold.value = -18;
      comp.ratio.value = 4;
    } else {
      gain.gain.value = 1.0;
      comp.threshold.value = 0;
      comp.ratio.value = 1;
    }
  };

  const ensureAudioGraph = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (sourceConnectedRef.current === el) {
      applyEffectsToNodes(eqPreset, volumeMode, voiceFilter);
      return;
    }

    const source = ctx.createMediaElementSource(el);
    const eqNodes = EQ_FREQUENCIES.map((freq) => {
      const node = ctx.createBiquadFilter();
      node.type = 'peaking';
      node.frequency.value = freq;
      node.Q.value = 1.4;
      node.gain.value = 0;
      return node;
    });

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 20;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 20000;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = 0;
    comp.ratio.value = 1;

    const gain = ctx.createGain();
    gain.gain.value = 1.0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.8;

    let prevNode: AudioNode = source;
    for (const node of eqNodes) {
      prevNode.connect(node);
      prevNode = node;
    }
    prevNode.connect(hp);
    hp.connect(lp);
    lp.connect(comp);
    comp.connect(gain);
    gain.connect(analyser);
    analyser.connect(ctx.destination);

    eqFiltersRef.current = eqNodes;
    voiceHighpassRef.current = hp;
    voiceLowpassRef.current = lp;
    compressorRef.current = comp;
    gainNodeRef.current = gain;
    analyserRef.current = analyser;
    sourceConnectedRef.current = el;
    applyEffectsToNodes(eqPreset, volumeMode, voiceFilter);
  };

  useEffect(() => {
    applyEffectsToNodes(eqPreset, volumeMode, voiceFilter);
  }, [eqPreset, volumeMode, voiceFilter]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed, audioFile]);

  // Live Canvas Audio Visualizer (only rendered in top tab bar while playing)
  useEffect(() => {
    if (!isPlaying || !audioFile || !visualizerSlot) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const resolveDark = () => {
      const theme = document.documentElement.dataset.theme;
      if (theme === 'dark') return true;
      if (theme === 'light') return false;
      return mediaQuery.matches;
    };
    let isDark = resolveDark();

    let rafId = 0;
    const barCount = 48;
    const dataArray = new Uint8Array(64);
    const peakHold = new Float32Array(barCount);

    const draw = () => {
      isDark = resolveDark();
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      const analyser = analyserRef.current;
      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(dataArray);
      } else {
        dataArray.fill(0);
      }

      const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
      const idleColor = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 116, 139, 0.24)';
      const capColor = isDark ? '#fecaca' : '#b91c1c';

      ctx2d.strokeStyle = gridColor;
      ctx2d.lineWidth = 1 * dpr;
      for (const frac of [0.33, 0.66]) {
        const yLine = Math.round(canvas.height * frac) + 0.5;
        ctx2d.beginPath();
        ctx2d.moveTo(0, yLine);
        ctx2d.lineTo(canvas.width, yLine);
        ctx2d.stroke();
      }

      const barGradient = ctx2d.createLinearGradient(0, canvas.height, 0, 0);
      if (isDark) {
        barGradient.addColorStop(0, 'rgba(153, 27, 27, 0.75)');
        barGradient.addColorStop(0.55, 'rgba(239, 68, 68, 0.92)');
        barGradient.addColorStop(1, 'rgba(252, 165, 165, 0.98)');
      } else {
        barGradient.addColorStop(0, 'rgba(248, 113, 113, 0.75)');
        barGradient.addColorStop(0.55, 'rgba(220, 38, 38, 0.9)');
        barGradient.addColorStop(1, 'rgba(153, 27, 27, 0.95)');
      }

      const gap = 2.5 * dpr;
      const barWidth = Math.max(2 * dpr, (canvas.width - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const val = dataArray[i] / 255;
        if (val >= peakHold[i]) {
          peakHold[i] = val;
        } else {
          peakHold[i] = Math.max(0, peakHold[i] - 0.018);
        }

        const minH = 3 * dpr;
        const usableH = canvas.height - 8 * dpr;
        const barH = Math.max(minH, val * usableH);
        const x = i * (barWidth + gap);
        const y = canvas.height - barH;

        ctx2d.fillStyle = isPlaying && val > 0.03 ? barGradient : idleColor;
        if (typeof ctx2d.roundRect === 'function') {
          ctx2d.beginPath();
          ctx2d.roundRect(x, y, barWidth, barH, 1.5 * dpr);
          ctx2d.fill();
        } else {
          ctx2d.fillRect(x, y, barWidth, barH);
        }

        if (isPlaying && peakHold[i] > 0.05) {
          const capY = canvas.height - peakHold[i] * usableH - 2 * dpr;
          ctx2d.fillStyle = capColor;
          ctx2d.globalAlpha = 0.85;
          ctx2d.fillRect(x, Math.max(1 * dpr, capY), barWidth, 2 * dpr);
          ctx2d.globalAlpha = 1;
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    const onSchemeChange = () => {
      isDark = resolveDark();
    };
    mediaQuery.addEventListener('change', onSchemeChange);

    draw();
    return () => {
      mediaQuery.removeEventListener('change', onSchemeChange);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, audioFile, visualizerSlot]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onTimeUpdate = () => {
      const t = el.currentTime;
      setCurrentTime(t);
      if (stopAtRef.current !== null && t >= stopAtRef.current) {
        el.pause();
        stopAtRef.current = null;
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      setIsPlaying(false);
      stopAtRef.current = null;
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setTotalDuration(el.duration);
      }
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    el.addEventListener('loadedmetadata', onLoadedMetadata);
    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('loadedmetadata', onLoadedMetadata);
    };
  }, [audioFile]);

  const effectiveDuration = totalDuration || audioFile?.duration || 0;

  const seekTo = (
    seconds: number,
    autoPlay = false,
    stopAt: number | null = null,
    overrideSpeed?: number
  ) => {
    const el = audioRef.current;
    if (!el || effectiveDuration <= 0) return;
    const clamped = Math.max(0, Math.min(effectiveDuration, seconds));
    stopAtRef.current = stopAt;
    el.currentTime = clamped;
    setCurrentTime(clamped);
    if (autoPlay) {
      ensureAudioGraph();
      el.playbackRate = overrideSpeed ?? speed;
      el.play().catch(() => {});
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      ensureAudioGraph();
      el.playbackRate = speed;
      if (editingSegmentId) {
        const cur = el.currentTime;
        const startPos =
          cur < rangeStartSec || cur >= rangeEndSec - 0.15 ? rangeStartSec : cur;
        stopAtRef.current = rangeEndSec;
        el.currentTime = startPos;
        setCurrentTime(startPos);
      } else {
        stopAtRef.current = null;
      }
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const setActiveRange = (nextStart: number, nextEnd: number, syncEditingRow = false) => {
    const maxD = effectiveDuration;
    const clampedStart = Math.max(0, Math.min(nextStart, Math.max(0, nextEnd - 0.5)));
    const clampedEnd = Math.min(maxD, Math.max(nextEnd, clampedStart + 0.5));
    const startVal = Number(clampedStart.toFixed(2));
    const endVal = Number(clampedEnd.toFixed(2));
    const startFmt = formatTime(startVal);
    const endFmt = formatTime(endVal);
    setRangeStartSec(startVal);
    setRangeEndSec(endVal);
    setRangeStartText(startFmt);
    setRangeEndText(endFmt);

    if (syncEditingRow && editingSegmentId) {
      setSegments((prev) =>
        prev.map((seg) =>
          seg.id === editingSegmentId
            ? {
                ...seg,
                start: startVal,
                end: endVal,
                startText: startFmt,
                endText: endFmt,
                duration: Number(Math.max(0, endVal - startVal).toFixed(2)),
                savedPath: null,
              }
            : seg
        )
      );
      if (isPlaying) {
        stopAtRef.current = endVal;
      }
    }
  };

  const handleSelectFile = async () => {
    setErrorMsg(null);
    setExportedFiles([]);
    setPendingConflict(null);
    try {
      const files = await window.ytDownloader.selectAudioFiles(false, defaultInputDir);
      if (files.length === 0) return;
      const picked = files[0];
      setAudioFile(picked);
      setTotalDuration(picked.duration);
      setCurrentTime(0);
      setIsPlaying(false);
      stopAtRef.current = null;

      setRangeStartSec(0);
      setRangeEndSec(picked.duration);
      setRangeStartText('00:00');
      setRangeEndText(formatTime(picked.duration));
      setSegments([]);
      setEditingSegmentId(null);
      setLastUsedMethod(null);
      setHistogramBars([]);
      window.ytDownloader
        .getAudioHistogram(picked.filePath, 140)
        .then(setHistogramBars)
        .catch(() => {});
    } catch (err) {
      setErrorMsg(cleanError(err, 'Không thể mở file MP3.'));
    }
  };

  const handleSnapHandleToPlayhead = (target: 'start' | 'end') => {
    const cur = audioRef.current?.currentTime ?? currentTime;
    if (target === 'start') {
      const nextEnd = cur >= rangeEndSec ? effectiveDuration : rangeEndSec;
      setActiveRange(cur, nextEnd, true);
    } else {
      const nextStart = cur <= rangeStartSec ? 0 : rangeStartSec;
      setActiveRange(nextStart, cur, true);
    }
  };

  const handleConfirmRecordSegment = () => {
    if (!audioFile || rangeEndSec <= rangeStartSec + 0.2) return;
    setErrorMsg(null);
    const start = Number(rangeStartSec.toFixed(2));
    const end = Number(rangeEndSec.toFixed(2));

    if (editingSegmentId) {
      setSegments((prev) =>
        prev.map((seg) =>
          seg.id === editingSegmentId
            ? {
                ...seg,
                start,
                end,
                duration: Number((end - start).toFixed(2)),
                startText: formatTime(start),
                endText: formatTime(end),
                eqPreset,
                fadeInSec,
                fadeOutSec,
                speed,
                volumeMode,
                voiceFilter,
              }
            : seg
        )
      );
      return;
    }

    const stem = audioFile.fileName.replace(/\.mp3$/i, '');
    const nextIdx = segments.length + 1;
    const defaultName = `${stem} - Đoạn ${String(nextIdx).padStart(2, '0')}`;

    const newSeg: EditableSegment = {
      id: `seg-mark-${Date.now()}-${nextIdx}`,
      name: defaultName,
      start,
      end,
      duration: Number((end - start).toFixed(2)),
      startText: formatTime(start),
      endText: formatTime(end),
      selected: true,
      eqPreset,
      fadeInSec,
      fadeOutSec,
      speed,
      volumeMode,
      voiceFilter,
      savedPath: null,
    };

    setSegments((prev) => [...prev, newSeg]);

    if (end < effectiveDuration - 1) {
      setActiveRange(end, effectiveDuration);
    }
  };

  const handleTogglePlayRow = (seg: EditableSegment) => {
    const el = audioRef.current;
    if (editingSegmentId === seg.id && isPlaying && el) {
      el.pause();
      return;
    }

    setEditingSegmentId(seg.id);
    setActiveRange(seg.start, seg.end);
    setEqPreset(seg.eqPreset);
    setFadeInSec(seg.fadeInSec);
    setFadeOutSec(seg.fadeOutSec);
    setSpeed(seg.speed);
    setVolumeMode(seg.volumeMode);
    setVoiceFilter(seg.voiceFilter);
    applyEffectsToNodes(seg.eqPreset, seg.volumeMode, seg.voiceFilter);

    const cur = el?.currentTime ?? 0;
    const resumeInside =
      editingSegmentId === seg.id && cur >= seg.start && cur < seg.end - 0.15;
    seekTo(resumeInside ? cur : seg.start, true, seg.end, seg.speed);
  };

  const handleExitEditSegment = () => {
    setEditingSegmentId(null);
    stopAtRef.current = null;
  };

  const clientXToSeconds = (clientX: number): number => {
    const bar = timelineRef.current;
    if (!bar || effectiveDuration <= 0) return 0;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((ratio * effectiveDuration).toFixed(2));
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { kind: 'playhead' };
    const sec = clientXToSeconds(e.clientX);
    if (editingSegmentId) {
      const clamped = Math.max(rangeStartSec, Math.min(rangeEndSec, sec));
      seekTo(clamped, true, rangeEndSec);
    } else {
      seekTo(sec, true);
    }
  };

  const handleHandlePointerDown = (target: DragTarget, e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    timelineRef.current?.setPointerCapture(e.pointerId);
    dragRef.current = target;
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = dragRef.current;
    if (!target || effectiveDuration <= 0) return;
    const sec = clientXToSeconds(e.clientX);

    if (target.kind === 'playhead') {
      seekTo(sec, false);
    } else if (target.kind === 'range-start') {
      setActiveRange(sec, rangeEndSec, true);
      seekTo(sec, false);
    } else if (target.kind === 'range-end') {
      setActiveRange(rangeStartSec, sec, true);
      seekTo(sec, false);
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  const executeExport = async (
    targetSegments: EditableSegment[],
    singleRowId: string | null,
    conflictMode: ConflictMode
  ) => {
    if (!audioFile || !splitOutputDir) return;
    if (singleRowId) {
      setExportingRowId(singleRowId);
    } else {
      setIsSplitting(true);
    }
    setErrorMsg(null);
    setPendingConflict(null);
    setExportedFiles([]);

    try {
      const outputs = await window.ytDownloader.splitMp3Segments({
        filePath: audioFile.filePath,
        outputDir: splitOutputDir,
        segments: targetSegments.map((seg) => ({
          name: seg.name,
          start: parseTime(seg.startText)!,
          end: parseTime(seg.endText)!,
          effects: {
            eqPreset: seg.eqPreset,
            fadeInSec: seg.fadeInSec,
            fadeOutSec: seg.fadeOutSec,
            speed: seg.speed,
            volumeMode: seg.volumeMode,
            voiceFilter: seg.voiceFilter,
          },
        })),
        conflictMode,
      });

      if (outputs.length > 0) {
        const pathById = new Map<string, string>();
        targetSegments.forEach((seg, idx) => {
          if (outputs[idx]) pathById.set(seg.id, outputs[idx]);
        });
        setSegments((prev) =>
          prev.map((item) =>
            pathById.has(item.id) ? { ...item, savedPath: pathById.get(item.id)! } : item
          )
        );
        setExportedFiles(outputs);
      }
    } catch (err) {
      setErrorMsg(cleanError(err, 'Xuất file MP3 thất bại.'));
    } finally {
      setExportingRowId(null);
      setIsSplitting(false);
    }
  };

  const requestExportWithCheck = async (
    targetSegments: EditableSegment[],
    singleRowId: string | null
  ) => {
    if (!audioFile || !splitOutputDir) return;
    for (const seg of targetSegments) {
      const s = parseTime(seg.startText);
      const e = parseTime(seg.endText);
      if (s === null || e === null || e <= s) {
        setErrorMsg(`Mốc thời gian không hợp lệ ở "${seg.name}".`);
        return;
      }
    }

    setErrorMsg(null);
    setPendingConflict(null);

    const existing = await window.ytDownloader.checkExistingMp3Files(
      splitOutputDir,
      targetSegments.map((s) => s.name)
    );

    if (existing.length > 0) {
      setPendingConflict({
        existingFiles: existing,
        targetSegments,
        singleRowId,
      });
      return;
    }

    await executeExport(targetSegments, singleRowId, 'error');
  };

  const handleExportSingleRow = async (seg: EditableSegment) => {
    await requestExportWithCheck([seg], seg.id);
  };

  const handleDetectSongs = async () => {
    if (!audioFile) return;
    setIsDetecting(true);
    setErrorMsg(null);
    setExportedFiles([]);
    setPendingConflict(null);
    try {
      const result = await window.ytDownloader.detectMp3Segments({
        filePath: audioFile.filePath,
        method: detectMethod,
        noiseDb,
        minSilenceSec,
        minEnergyRatio,
        minTrackSec,
      });
      const mapped: EditableSegment[] = result.segments.map((seg) => ({
        ...seg,
        startText: formatTime(seg.start),
        endText: formatTime(seg.end),
        selected: true,
        eqPreset,
        fadeInSec,
        fadeOutSec,
        speed,
        volumeMode,
        voiceFilter,
        savedPath: null,
      }));
      setSegments(mapped);
      setEditingSegmentId(null);
      setLastUsedMethod(result.usedMethod);
    } catch (err) {
      setErrorMsg(cleanError(err, 'Không thể gợi ý các đoạn cắt trong file MP3.'));
    } finally {
      setIsDetecting(false);
    }
  };

  const updateSegment = (id: string, patch: Partial<EditableSegment>) => {
    setSegments((prev) =>
      prev.map((seg) => {
        if (seg.id !== id) return seg;
        const next = { ...seg, ...patch };
        const parsedStart = parseTime(next.startText);
        const parsedEnd = parseTime(next.endText);
        if (parsedStart !== null) next.start = parsedStart;
        if (parsedEnd !== null) next.end = parsedEnd;
        next.duration = Math.max(0, next.end - next.start);
        return next;
      })
    );

    // If editing this active row's effects, reflect immediately in live preview
    if (editingSegmentId === id) {
      if (patch.eqPreset !== undefined) setEqPreset(patch.eqPreset);
      if (patch.fadeInSec !== undefined) setFadeInSec(patch.fadeInSec);
      if (patch.fadeOutSec !== undefined) setFadeOutSec(patch.fadeOutSec);
      if (patch.speed !== undefined) setSpeed(patch.speed);
      if (patch.volumeMode !== undefined) setVolumeMode(patch.volumeMode);
      if (patch.voiceFilter !== undefined) setVoiceFilter(patch.voiceFilter);
    }
  };

  const commitSegmentTimeEdit = (seg: EditableSegment, field: 'start' | 'end') => {
    const parsedStart = parseTime(seg.startText);
    const parsedEnd = parseTime(seg.endText);
    const maxD = effectiveDuration;

    let nextStart = parsedStart !== null ? parsedStart : seg.start;
    let nextEnd = parsedEnd !== null ? parsedEnd : seg.end;

    nextStart = Math.max(0, Math.min(nextStart, Math.max(0, maxD - 0.5)));
    nextEnd = Math.max(0.5, Math.min(nextEnd, maxD));

    if (field === 'start' && nextStart >= nextEnd - 0.2) {
      nextEnd = Math.min(maxD, nextStart + 1);
    } else if (field === 'end' && nextEnd <= nextStart + 0.2) {
      nextStart = Math.max(0, nextEnd - 1);
    }

    const finalStart = Number(nextStart.toFixed(2));
    const finalEnd = Number(nextEnd.toFixed(2));

    setSegments((prev) =>
      prev.map((item) =>
        item.id === seg.id
          ? {
              ...item,
              start: finalStart,
              end: finalEnd,
              startText: formatTime(finalStart),
              endText: formatTime(finalEnd),
              duration: Number(Math.max(0, finalEnd - finalStart).toFixed(2)),
              savedPath: null,
            }
          : item
      )
    );

    setEditingSegmentId(seg.id);
    setActiveRange(finalStart, finalEnd);
    setEqPreset(seg.eqPreset);
    setFadeInSec(seg.fadeInSec);
    setFadeOutSec(seg.fadeOutSec);
    setSpeed(seg.speed);
    setVolumeMode(seg.volumeMode);
    setVoiceFilter(seg.voiceFilter);
    applyEffectsToNodes(seg.eqPreset, seg.volumeMode, seg.voiceFilter);

    if (field === 'start') {
      seekTo(finalStart, true, finalEnd, seg.speed);
    } else if (isPlaying) {
      stopAtRef.current = finalEnd;
    }
  };

  const handleRequestMergeWithNext = (index: number) => {
    if (index < 0 || index >= segments.length - 1) return;
    const first = segments[index];
    const second = segments[index + 1];
    setPendingMerge({
      index,
      first,
      second,
      mergedName: first.name,
    });
  };

  const handleConfirmMerge = () => {
    if (!pendingMerge) return;
    const { index, mergedName } = pendingMerge;
    if (index < 0 || index >= segments.length - 1) {
      setPendingMerge(null);
      return;
    }
    setSegments((prev) => {
      if (index < 0 || index >= prev.length - 1) return prev;
      const curr = prev[index];
      const nextSeg = prev[index + 1];
      const merged: EditableSegment = {
        ...curr,
        name: mergedName.trim() || curr.name,
        end: nextSeg.end,
        endText: nextSeg.endText,
        duration: Math.max(0, nextSeg.end - curr.start),
        savedPath: null,
      };
      return [...prev.slice(0, index), merged, ...prev.slice(index + 2)];
    });
    setPendingMerge(null);
  };

  const handleRemoveSegment = (id: string) => {
    if (editingSegmentId === id) {
      setEditingSegmentId(null);
      stopAtRef.current = null;
    }
    setSegments((prev) => prev.filter((s) => s.id !== id));
  };

  const getUsedMethodLabel = (method: UsedDetectMethod): string => {
    if (method === 'chapters') return '1. Chapters / Tracklist';
    if (method === 'silence') return '2. Khoảng lặng (noiseDb)';
    return '3. Ngưỡng min histogram';
  };

  const handleExportSelected = async () => {
    if (!audioFile || !splitOutputDir) return;
    const chosen = segments.filter((s) => s.selected);
    if (chosen.length === 0) {
      setErrorMsg('Hãy tick chọn ít nhất 1 đoạn trong bảng để xuất file.');
      return;
    }
    await requestExportWithCheck(chosen, null);
  };

  const buildEffectSummary = (): { isActive: boolean; text: string } => {
    const parts: string[] = [];
    if (eqPreset !== 'flat') {
      const label = EQ_OPTIONS.find((o) => o.value === eqPreset)?.label || eqPreset;
      parts.push(`${label}: ${EQ_DESCRIPTIONS[eqPreset]}`);
    }
    if (volumeMode !== 'normal') {
      const label = VOLUME_OPTIONS.find((o) => o.value === volumeMode)?.label;
      if (label) parts.push(`Âm lượng ${label}`);
    }
    if (voiceFilter !== 'none') {
      const label = VOICE_FILTER_OPTIONS.find((o) => o.value === voiceFilter)?.label;
      if (label) parts.push(`Lọc: ${label}`);
    }
    if (fadeInSec > 0) parts.push(`Fade In ${fadeInSec}s`);
    if (fadeOutSec > 0) parts.push(`Fade Out ${fadeOutSec}s`);
    if (Math.abs(speed - 1) > 0.01) parts.push(`Tốc độ ${speed}x`);

    if (parts.length === 0) {
      return { isActive: false, text: 'Âm thanh gốc (cắt nhanh không giảm chất lượng)' };
    }
    return { isActive: true, text: parts.join(' • ') };
  };

  const effectSummary = buildEffectSummary();
  const selectedSegmentCount = segments.filter((s) => s.selected).length;
  const allSelected = segments.length > 0 && selectedSegmentCount === segments.length;
  const playheadPct = effectiveDuration > 0 ? (currentTime / effectiveDuration) * 100 : 0;
  const rangeStartPct = effectiveDuration > 0 ? (rangeStartSec / effectiveDuration) * 100 : 0;
  const rangeEndPct = effectiveDuration > 0 ? (rangeEndSec / effectiveDuration) * 100 : 100;

  return (
    <div className="tool-stack">
      {isPlaying &&
        audioFile &&
        visualizerSlot &&
        createPortal(
          <canvas
            ref={canvasRef}
            className="audio-visualizer is-topbar"
            aria-label="Sóng nhạc theo nhịp"
          />,
          visualizerSlot
        )}

      <section className="card">
        {!audioFile ? (
          <div className="empty-picker">
            <Music size={22} style={{ color: 'var(--accent)' }} />
            <span>Chưa chọn file MP3 nào để cắt.</span>
            <button
              type="button"
              className="btn btn-primary btn-compact"
              onClick={handleSelectFile}
              disabled={!hasFfmpeg}
            >
              <FolderOpen size={15} />
              Chọn file MP3
            </button>
          </div>
        ) : (
          <div className="split-player-wrap">
            <div className="audio-file-meta">
              <Music size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              <span className="audio-file-name" title={audioFile.filePath}>
                {audioFile.fileName}
              </span>
              <span className="task-pill">{formatTime(effectiveDuration)}</span>
              <span className="task-pill">{formatSize(audioFile.sizeBytes)}</span>
              <button
                type="button"
                className="btn btn-primary btn-compact"
                onClick={handleSelectFile}
                disabled={!hasFfmpeg}
              >
                <FolderOpen size={14} />
                Đổi file MP3
              </button>
            </div>

            <audio
              ref={audioRef}
              crossOrigin="anonymous"
              preload="metadata"
              src={`media-file://local?path=${encodeURIComponent(audioFile.filePath)}`}
            />

            <div className="visual-player">
              <div className="player-toolbar">
                <div className="player-controls-left">
                  <button
                    type="button"
                    className="btn btn-primary btn-icon"
                    onClick={togglePlay}
                    title={isPlaying ? 'Tạm dừng' : 'Phát'}
                    aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
                  >
                    {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => seekTo(currentTime - 5, isPlaying)}
                    title="Lùi 5 giây"
                  >
                    <RotateCcw size={14} /> 5s
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => seekTo(currentTime + 5, isPlaying)}
                    title="Tua tới 5 giây"
                  >
                    <RotateCw size={14} /> 5s
                  </button>
                  <span className="player-time-readout">
                    <strong>{formatTime(currentTime)}</strong> / {formatTime(effectiveDuration)}
                  </span>
                </div>

                <div className="player-controls-right">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => handleSnapHandleToPlayhead('start')}
                    title="Đặt điểm bắt đầu tại vị trí đang nghe"
                  >
                    Đặt đầu
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => handleSnapHandleToPlayhead('end')}
                    title="Đặt điểm kết thúc tại vị trí đang nghe"
                  >
                    Đặt cuối
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    onClick={() => seekTo(rangeStartSec, true, rangeEndSec)}
                    title="Nghe thử đúng đoạn đang chọn"
                  >
                    <Play size={13} />
                    Nghe đoạn
                  </button>
                  <div className="range-ref-inputs">
                    <input
                      type="text"
                      className="text-input seg-time-input"
                      value={rangeStartText}
                      onChange={(e) => {
                        setRangeStartText(e.target.value);
                        const parsed = parseTime(e.target.value);
                        if (parsed !== null && parsed < rangeEndSec) {
                          setActiveRange(parsed, rangeEndSec, true);
                        }
                      }}
                      title="Tinh chỉnh điểm bắt đầu"
                    />
                    <span className="seg-arrow">→</span>
                    <input
                      type="text"
                      className="text-input seg-time-input"
                      value={rangeEndText}
                      onChange={(e) => {
                        setRangeEndText(e.target.value);
                        const parsed = parseTime(e.target.value);
                        if (parsed !== null && parsed > rangeStartSec) {
                          setActiveRange(rangeStartSec, Math.min(effectiveDuration, parsed), true);
                        }
                      }}
                      title="Tinh chỉnh điểm kết thúc"
                    />
                  </div>
                  {!editingSegmentId ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-compact"
                      onClick={handleConfirmRecordSegment}
                      title="Xác nhận và ghi dấu đoạn này xuống bảng bên dưới"
                    >
                      <BookmarkPlus size={14} />
                      Ghi dấu ({rangeStartText} → {rangeEndText})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={handleExitEditSegment}
                      title="Thoát chỉnh sửa đoạn này để ghi dấu đoạn mới"
                    >
                      <X size={14} /> Bỏ chọn
                    </button>
                  )}
                </div>
              </div>

              <div
                ref={timelineRef}
                className="timeline-track"
                onPointerDown={handleTimelinePointerDown}
                onPointerMove={handleTimelinePointerMove}
                onPointerUp={handleTimelinePointerUp}
                onPointerCancel={handleTimelinePointerUp}
                role="slider"
                aria-label="Thanh thời gian và cắt audio"
                aria-valuemin={0}
                aria-valuemax={Math.round(effectiveDuration)}
                aria-valuenow={Math.round(currentTime)}
                tabIndex={0}
              >
                {histogramBars.length > 0 && (
                  <div className="timeline-histogram" aria-hidden="true">
                    {histogramBars.map((amp, idx) => {
                      const barPct = ((idx + 0.5) / histogramBars.length) * 100;
                      const isPlayed = barPct <= playheadPct;
                      const isInSelection = barPct >= rangeStartPct && barPct <= rangeEndPct;
                      return (
                        <span
                          key={idx}
                          className={`timeline-hist-bar ${isPlayed ? 'is-played' : ''} ${isInSelection ? 'is-in-selection' : ''}`}
                          style={{ height: `${Math.round(amp * 100)}%` }}
                        />
                      );
                    })}
                  </div>
                )}

                {segments.map((seg, idx) => {
                  const leftPct = effectiveDuration > 0 ? (seg.start / effectiveDuration) * 100 : 0;
                  const widthPct =
                    effectiveDuration > 0
                      ? ((seg.end - seg.start) / effectiveDuration) * 100
                      : 0;
                  return (
                    <div
                      key={seg.id}
                      className={`recorded-strip ${idx % 2 === 0 ? 'strip-a' : 'strip-b'}`}
                      style={{ left: `${leftPct}%`, width: `${Math.max(0.5, widthPct)}%` }}
                      title={`Đã ghi dấu: ${seg.name} (${seg.startText} → ${seg.endText})`}
                    />
                  );
                })}

                <div
                  className="timeline-selection"
                  style={{
                    left: `${rangeStartPct}%`,
                    width: `${Math.max(0, rangeEndPct - rangeStartPct)}%`,
                  }}
                />
                <div
                  className="timeline-handle handle-start"
                  style={{ left: `${rangeStartPct}%` }}
                  onPointerDown={(e) => handleHandlePointerDown({ kind: 'range-start' }, e)}
                  title={`Kéo chỉnh điểm bắt đầu (${rangeStartText})`}
                >
                  <span className="handle-tag">{rangeStartText}</span>
                </div>
                <div
                  className="timeline-handle handle-end"
                  style={{ left: `${rangeEndPct}%` }}
                  onPointerDown={(e) => handleHandlePointerDown({ kind: 'range-end' }, e)}
                  title={`Kéo chỉnh điểm kết thúc (${rangeEndText})`}
                >
                  <span className="handle-tag">{rangeEndText}</span>
                </div>

                <div className="timeline-playhead" style={{ left: `${playheadPct}%` }} />
              </div>

              <div className="effects-panel">
                <div className="effects-bar">
                  <div className="effects-title">
                    <Sliders size={13} />
                    <span>Hiệu ứng âm thanh</span>
                  </div>

                  <div className="effect-chip">
                    <label htmlFor="player-eq-select">EQ</label>
                    <select
                      id="player-eq-select"
                      className="select-compact"
                      value={eqPreset}
                      onChange={(e) => {
                        const val = e.target.value as EqPreset;
                        setEqPreset(val);
                        if (editingSegmentId) updateSegment(editingSegmentId, { eqPreset: val });
                      }}
                    >
                      {EQ_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <div
                      className={`effect-info-wrap ${showEffectTooltip ? 'is-open' : ''}`}
                      onMouseLeave={() => setShowEffectTooltip(false)}
                    >
                      <button
                        type="button"
                        className={`effect-info-btn ${effectSummary.isActive ? 'is-active' : ''}`}
                        onClick={() => setShowEffectTooltip((prev) => !prev)}
                        aria-label="Giải thích hiệu ứng âm thanh đang chọn"
                        aria-expanded={showEffectTooltip}
                      >
                        <Info size={14} />
                      </button>
                      <div className="effect-info-popover" role="tooltip">
                        {effectSummary.text}
                      </div>
                    </div>
                  </div>

                  <label className="effect-chip">
                    <span>Âm lượng</span>
                    <select
                      className="select-compact"
                      value={volumeMode}
                      onChange={(e) => {
                        const val = e.target.value as VolumeMode;
                        setVolumeMode(val);
                        if (editingSegmentId) updateSegment(editingSegmentId, { volumeMode: val });
                      }}
                    >
                      {VOLUME_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="effect-chip">
                    <span>Lọc âm</span>
                    <select
                      className="select-compact"
                      value={voiceFilter}
                      onChange={(e) => {
                        const val = e.target.value as VoiceFilterMode;
                        setVoiceFilter(val);
                        if (editingSegmentId)
                          updateSegment(editingSegmentId, { voiceFilter: val });
                      }}
                    >
                      {VOICE_FILTER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="effect-chip">
                    <span>Tốc độ</span>
                    <select
                      className="select-compact"
                      value={speed}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSpeed(val);
                        if (editingSegmentId) updateSegment(editingSegmentId, { speed: val });
                      }}
                    >
                      {SPEED_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="effect-chip">
                    <span>Fade In</span>
                    <select
                      className="select-compact"
                      value={fadeInSec}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setFadeInSec(val);
                        if (editingSegmentId) updateSegment(editingSegmentId, { fadeInSec: val });
                      }}
                    >
                      {FADE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="effect-chip">
                    <span>Fade Out</span>
                    <select
                      className="select-compact"
                      value={fadeOutSec}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setFadeOutSec(val);
                        if (editingSegmentId) updateSegment(editingSegmentId, { fadeOutSec: val });
                      }}
                    >
                      {FADE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {audioFile && (
        <section className="card">
          <div className="detect-controls">
            <div className="control-group">
              <label className="control-label" htmlFor="detect-method">
                Kiểu gợi ý
              </label>
              <select
                id="detect-method"
                className="select-input"
                value={detectMethod}
                onChange={(e) => setDetectMethod(e.target.value as DetectMethod)}
              >
                <option value="auto">Tự động (Chapters → noiseDb → Min histogram)</option>
                <option value="chapters">Chỉ đọc Chapters</option>
                <option value="silence">Chỉ dùng Khoảng lặng (noiseDb)</option>
                <option value="min-energy">Chỉ dùng Ngưỡng min histogram</option>
              </select>
            </div>

            {(detectMethod === 'auto' || detectMethod === 'silence') && (
              <>
                <div className="control-group">
                  <label className="control-label" htmlFor="noise-db">
                    Ngưỡng im lặng
                  </label>
                  <select
                    id="noise-db"
                    className="select-input"
                    value={noiseDb}
                    onChange={(e) => setNoiseDb(Number(e.target.value))}
                  >
                    <option value={-30}>-30 dB (Nhạy cao)</option>
                    <option value={-35}>-35 dB (Chuẩn)</option>
                    <option value={-40}>-40 dB (Ít nhạy)</option>
                  </select>
                </div>

                <div className="control-group">
                  <label className="control-label" htmlFor="min-silence">
                    Khoảng lặng tối thiểu
                  </label>
                  <select
                    id="min-silence"
                    className="select-input"
                    value={minSilenceSec}
                    onChange={(e) => setMinSilenceSec(Number(e.target.value))}
                  >
                    <option value={1.0}>1.0 giây</option>
                    <option value={1.5}>1.5 giây</option>
                    <option value={1.8}>1.8 giây (Chuẩn)</option>
                    <option value={2.5}>2.5 giây</option>
                  </select>
                </div>
              </>
            )}

            {(detectMethod === 'auto' || detectMethod === 'min-energy') && (
              <div className="control-group">
                <label className="control-label" htmlFor="min-energy-ratio">
                  Ngưỡng min histogram
                </label>
                <select
                  id="min-energy-ratio"
                  className="select-input"
                  value={minEnergyRatio}
                  onChange={(e) => setMinEnergyRatio(Number(e.target.value))}
                >
                  <option value={0.2}>20% trung bình (Sâu nhất)</option>
                  <option value={0.3}>30% trung bình (Chuẩn)</option>
                  <option value={0.45}>45% trung bình (Nhạy hơn)</option>
                </select>
              </div>
            )}

            <div className="control-group">
              <label className="control-label" htmlFor="min-track">
                Độ dài bài tối thiểu
              </label>
              <select
                id="min-track"
                className="select-input"
                value={minTrackSec}
                onChange={(e) => setMinTrackSec(Number(e.target.value))}
              >
                <option value={15}>15 giây</option>
                <option value={20}>20 giây (Chuẩn)</option>
                <option value={45}>45 giây</option>
                <option value={90}>90 giây</option>
              </select>
            </div>

            <div className="download-action">
              <button
                type="button"
                className="btn btn-primary btn-compact"
                onClick={handleDetectSongs}
                disabled={isDetecting}
              >
                {isDetecting ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    Đang gợi ý...
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    Gợi ý tách files
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="segments-block" style={{ marginTop: 16 }}>
            <div className="segments-toolbar">
              <div className="queue-header-left segments-header-left">
                <h3 className="queue-title">
                  Bảng các đoạn đã ghi dấu
                  <span className="queue-count">{segments.length}</span>
                  {lastUsedMethod && (
                    <div
                      className={`effect-info-wrap ${showMethodTooltip ? 'is-open' : ''}`}
                      onMouseLeave={() => setShowMethodTooltip(false)}
                    >
                      <button
                        type="button"
                        className="effect-info-btn is-active"
                        onClick={() => setShowMethodTooltip((prev) => !prev)}
                        aria-label="Nguồn gợi ý tách file"
                        aria-expanded={showMethodTooltip}
                      >
                        <Info size={13} />
                      </button>
                      <div className="effect-info-popover" role="tooltip">
                        Nguồn gợi ý: <strong>{getUsedMethodLabel(lastUsedMethod)}</strong>
                      </div>
                    </div>
                  )}
                </h3>

                <div className="output-dir-inline">
                  <span className="output-dir-label">Thư mục lưu:</span>
                  <button
                    type="button"
                    className="folder-picker-field is-compact"
                    onClick={handleSelectSplitOutputDir}
                    title={`Bấm để đổi thư mục lưu (${splitOutputDir || 'Chưa chọn'})`}
                  >
                    <FolderOpen size={13} className="folder-picker-icon" />
                    <span className="folder-picker-path">
                      {splitOutputDir || 'Chọn thư mục lưu...'}
                    </span>
                    <span className="folder-picker-hint">Chọn…</span>
                  </button>
                </div>
              </div>

              <div className="segments-toolbar-actions">
                {splitOutputDir && (
                  <button
                    type="button"
                    className="btn-ghost"
                    title={openInFolderLabel}
                    aria-label={openInFolderLabel}
                    onClick={() => window.ytDownloader.openPath(splitOutputDir)}
                  >
                    <FolderOpen size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowAdvancedCols((prev) => !prev)}
                  title={
                    showAdvancedCols
                      ? 'Ẩn các cột Fade In, Fade Out, Tốc độ'
                      : 'Hiện các cột Fade In, Fade Out, Tốc độ'
                  }
                  aria-label={
                    showAdvancedCols
                      ? 'Ẩn các cột Fade In, Fade Out, Tốc độ'
                      : 'Hiện các cột Fade In, Fade Out, Tốc độ'
                  }
                >
                  {showAdvancedCols ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                {segments.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        setSegments([]);
                        setEditingSegmentId(null);
                      }}
                    >
                      <Trash2 size={14} /> Xoá bảng
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-compact"
                      onClick={handleExportSelected}
                      disabled={isSplitting || selectedSegmentCount === 0}
                    >
                      {isSplitting ? (
                        <>
                          <Loader2 size={14} className="spin" />
                          Đang xuất...
                        </>
                      ) : (
                        <>
                          <Scissors size={14} />
                          Xuất ({selectedSegmentCount})
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>

            {segments.length === 0 ? (
              <div className="queue-empty">
                Chưa có đoạn nào trong bảng. Hãy kéo chọn trên thanh nhạc rồi bấm{' '}
                <strong>Ghi dấu</strong>, hoặc bấm <strong>Gợi ý tách files</strong> ở trên.
              </div>
            ) : (
              <div className="segments-table-wrap">
                <table className="segments-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          className="task-checkbox"
                          checked={allSelected}
                          onChange={() =>
                            setSegments((prev) =>
                              prev.map((s) => ({ ...s, selected: !allSelected }))
                            )
                          }
                          title="Chọn / Bỏ chọn tất cả"
                          aria-label="Chọn tất cả các đoạn"
                        />
                      </th>
                      <th style={{ width: 42 }}>Nghe</th>
                      <th style={{ minWidth: 180 }}>Tên file xuất (.mp3)</th>
                      <th style={{ width: 82 }}>Bắt đầu</th>
                      <th style={{ width: 82 }}>Kết thúc</th>
                      <th style={{ width: 68 }}>Độ dài</th>
                      <th style={{ width: 124 }}>EQ</th>
                      {showAdvancedCols && (
                        <>
                          <th style={{ width: 86 }}>Fade In</th>
                          <th style={{ width: 86 }}>Fade Out</th>
                          <th style={{ width: 76 }}>Tốc độ</th>
                        </>
                      )}
                      <th style={{ width: 136 }}>Âm lượng</th>
                      <th style={{ width: 136 }}>Lọc âm</th>
                      <th style={{ width: 112, textAlign: 'right' }}>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {segments.map((seg, idx) => {
                      const isRowPlaying = editingSegmentId === seg.id && isPlaying;
                      return (
                        <tr
                          key={seg.id}
                          className={editingSegmentId === seg.id ? 'is-editing' : ''}
                        >
                          <td>
                            <input
                              type="checkbox"
                              className="task-checkbox"
                              checked={seg.selected}
                              onChange={(e) =>
                                updateSegment(seg.id, { selected: e.target.checked })
                              }
                              aria-label={`Chọn ${seg.name}`}
                            />
                          </td>
                          <td>
                            <button
                              type="button"
                              className={`btn-ghost ${isRowPlaying ? 'row-playing-btn' : ''}`}
                              title={
                                isRowPlaying
                                  ? 'Tạm dừng đoạn này'
                                  : `Nghe & chỉnh đoạn ${seg.startText} → ${seg.endText}`
                              }
                              onClick={() => handleTogglePlayRow(seg)}
                            >
                              {isRowPlaying ? <Pause size={14} /> : <Play size={14} />}
                            </button>
                          </td>
                          <td>
                            <textarea
                              rows={1}
                              className="text-input seg-name-input"
                              value={seg.name}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  name: e.target.value.replace(/[\r\n]+/g, ' '),
                                })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.currentTarget.blur();
                                }
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="text-input seg-time-input"
                              value={seg.startText}
                              onChange={(e) =>
                                updateSegment(seg.id, { startText: e.target.value })
                              }
                              onBlur={() => commitSegmentTimeEdit(seg, 'start')}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur();
                                }
                              }}
                              title="Nhập mốc bắt đầu rồi nhấn Enter hoặc bấm ra ngoài để cập nhật & phát lại"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="text-input seg-time-input"
                              value={seg.endText}
                              onChange={(e) =>
                                updateSegment(seg.id, { endText: e.target.value })
                              }
                              onBlur={() => commitSegmentTimeEdit(seg, 'end')}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur();
                                }
                              }}
                              title="Nhập mốc kết thúc rồi nhấn Enter hoặc bấm ra ngoài để cập nhật"
                            />
                          </td>
                          <td>
                            <span className="task-pill">{formatTime(seg.duration)}</span>
                          </td>
                          <td>
                            <select
                              className="select-row"
                              value={seg.eqPreset}
                              onChange={(e) =>
                                updateSegment(seg.id, { eqPreset: e.target.value as EqPreset })
                              }
                              aria-label="EQ cho đoạn này"
                            >
                              {EQ_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          {showAdvancedCols && (
                            <>
                              <td>
                                <select
                                  className="select-row"
                                  value={seg.fadeInSec}
                                  onChange={(e) =>
                                    updateSegment(seg.id, { fadeInSec: Number(e.target.value) })
                                  }
                                  aria-label="Fade In cho đoạn này"
                                >
                                  {FADE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className="select-row"
                                  value={seg.fadeOutSec}
                                  onChange={(e) =>
                                    updateSegment(seg.id, { fadeOutSec: Number(e.target.value) })
                                  }
                                  aria-label="Fade Out cho đoạn này"
                                >
                                  {FADE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className="select-row"
                                  value={seg.speed}
                                  onChange={(e) =>
                                    updateSegment(seg.id, { speed: Number(e.target.value) })
                                  }
                                  aria-label="Tốc độ cho đoạn này"
                                >
                                  {SPEED_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </>
                          )}
                          <td>
                            <select
                              className="select-row"
                              value={seg.volumeMode}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  volumeMode: e.target.value as VolumeMode,
                                })
                              }
                              aria-label="Âm lượng & Chuẩn hoá cho đoạn này"
                            >
                              {VOLUME_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <select
                              className="select-row"
                              value={seg.voiceFilter}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  voiceFilter: e.target.value as VoiceFilterMode,
                                })
                              }
                              aria-label="Lọc âm & Giọng nói cho đoạn này"
                            >
                              {VOICE_FILTER_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className={`btn-ghost ${seg.savedPath ? 'row-saved-btn' : ''}`}
                              title={
                                seg.savedPath
                                  ? `Đã lưu (${seg.savedPath}) — bấm để lưu lại`
                                  : 'Tải / Lưu riêng đoạn này thành file MP3'
                              }
                              disabled={exportingRowId === seg.id || isSplitting || !splitOutputDir}
                              onClick={() => handleExportSingleRow(seg)}
                            >
                              {exportingRowId === seg.id ? (
                                <Loader2 size={14} className="spin" />
                              ) : (
                                <Download size={14} />
                              )}
                            </button>
                            {idx < segments.length - 1 && (
                              <button
                                type="button"
                                className="btn-ghost"
                                title="Xem trước & gộp với đoạn kế tiếp"
                                onClick={() => handleRequestMergeWithNext(idx)}
                              >
                                <GitMerge size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn-ghost"
                              title="Xoá đoạn này"
                              onClick={() => handleRemoveSegment(seg.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <dialog
            ref={mergeDialogRef}
            className="merge-dialog"
            aria-label="Xác nhận gộp 2 đoạn"
            onClose={() => setPendingMerge(null)}
            onClick={(e) => {
              if (e.target === mergeDialogRef.current) {
                setPendingMerge(null);
              }
            }}
          >
            {pendingMerge && (
              <div className="merge-dialog-content">
                <div className="merge-confirm-header">
                  <GitMerge size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <strong>Xác nhận gộp 2 đoạn</strong>
                  <span className="task-pill">
                    {pendingMerge.first.startText} → {pendingMerge.second.endText} (
                    {formatTime(Math.max(0, pendingMerge.second.end - pendingMerge.first.start))})
                  </span>
                </div>

                <div className="merge-preview-items">
                  <div className="merge-preview-row">
                    <span className="merge-tag">Đoạn 1</span>
                    <span className="merge-item-name" title={pendingMerge.first.name}>
                      {pendingMerge.first.name}
                    </span>
                    <span className="task-pill">
                      {pendingMerge.first.startText} → {pendingMerge.first.endText}
                    </span>
                  </div>
                  <div className="merge-preview-row">
                    <span className="merge-tag">Đoạn 2</span>
                    <span className="merge-item-name" title={pendingMerge.second.name}>
                      {pendingMerge.second.name}
                    </span>
                    <span className="task-pill">
                      {pendingMerge.second.startText} → {pendingMerge.second.endText}
                    </span>
                  </div>
                </div>

                <div className="control-group">
                  <label className="control-label" htmlFor="merged-segment-name">
                    Tên file sau khi gộp (.mp3)
                  </label>
                  <textarea
                    id="merged-segment-name"
                    rows={1}
                    className="text-input seg-name-input"
                    value={pendingMerge.mergedName}
                    onChange={(e) =>
                      setPendingMerge((prev) =>
                        prev
                          ? { ...prev, mergedName: e.target.value.replace(/[\r\n]+/g, ' ') }
                          : null
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmMerge();
                      }
                    }}
                  />
                </div>

                <div className="merge-dialog-footer">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setPendingMerge(null)}
                  >
                    Huỷ
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-compact"
                    onClick={handleConfirmMerge}
                  >
                    <Check size={14} />
                    Xác nhận gộp
                  </button>
                </div>
              </div>
            )}
          </dialog>

          {pendingConflict && (
            <div className="conflict-banner" role="alert">
              <AlertTriangle size={16} style={{ color: 'var(--warning)', flexShrink: 0, marginTop: 2 }} />
              <div className="conflict-body">
                <strong>File đã tồn tại trong thư mục lưu:</strong>{' '}
                <span>{pendingConflict.existingFiles.join(', ')}</span>
              </div>
              <div className="conflict-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-compact"
                  onClick={() =>
                    executeExport(
                      pendingConflict.targetSegments,
                      pendingConflict.singleRowId,
                      'overwrite'
                    )
                  }
                >
                  Ghi đè
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() =>
                    executeExport(
                      pendingConflict.targetSegments,
                      pendingConflict.singleRowId,
                      'rename'
                    )
                  }
                >
                  Lưu tên mới (1)
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setPendingConflict(null)}
                >
                  Huỷ
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="error-msg" role="alert">
              <AlertTriangle size={15} />
              <span>{errorMsg}</span>
            </div>
          )}

          {exportedFiles.length > 0 && (
            <div className="success-banner" role="status">
              <CheckCircle2 size={16} style={{ color: 'var(--success)', flexShrink: 0 }} />
              <span>
                Đã xuất thành công <strong>{exportedFiles.length}</strong> file MP3 vào thư mục lưu.
              </span>
              <button
                type="button"
                className="btn-ghost"
                title={openInFolderLabel}
                aria-label={openInFolderLabel}
                onClick={() => window.ytDownloader.showInFinder(exportedFiles[0])}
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
