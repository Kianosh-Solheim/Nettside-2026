import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Dices,
  Play,
  RotateCcw,
  Shuffle,
  ArrowDownAZ,
  Trash2,
  Volume2,
  VolumeX,
  Plus,
  X,
  Trophy,
  Sparkles,
  UserMinus,
  Undo2,
  Check,
  Copy,
  Download,
  Upload,
  Maximize2,
  Minimize2,
} from 'lucide-react';

type ConfettiShape = 'rect' | 'circle' | 'ribbon' | 'star' | 'snowflake' | 'egg';

interface PaletteOption {
  id: string;
  name: string;
  category: 'classic' | 'seasonal';
  colors: string[];
  pointerColor: string;
  accentColor: string;
  bezelStroke: string;
  pegColor: string;
  arenaTint: string;
  confettiColors: string[];
  confettiShapes: ConfettiShape[];
}

const WHEEL_PALETTES: PaletteOption[] = [
  {
    id: 'editorial',
    name: 'Editorial',
    category: 'classic',
    colors: ['#e31c28', '#1e293b', '#d97706', '#0f766e', '#3730a3', '#9f1239', '#3f6212', '#475569'],
    pointerColor: '#e31c28',
    accentColor: '#e31c28',
    bezelStroke: 'rgba(227, 28, 40, 0.25)',
    pegColor: '#ffffff',
    arenaTint: 'radial-gradient(circle at 50% 45%, rgba(227, 28, 40, 0.06), transparent 68%)',
    confettiColors: ['#e31c28', '#f59e0b', '#10b981', '#0ea5e9', '#ec4899', '#eab308', '#ffffff'],
    confettiShapes: ['rect', 'circle', 'ribbon'],
  },
  {
    id: 'nordic',
    name: 'Nordic Fjord',
    category: 'classic',
    colors: ['#0f4c5c', '#e36414', '#2a9d8f', '#5f0f40', '#fb8b24', '#264653', '#8ab17d', '#9a031e'],
    pointerColor: '#e36414',
    accentColor: '#0f4c5c',
    bezelStroke: 'rgba(15, 76, 92, 0.35)',
    pegColor: '#ffffff',
    arenaTint: 'radial-gradient(circle at 50% 45%, rgba(15, 76, 92, 0.08), transparent 68%)',
    confettiColors: ['#0f4c5c', '#e36414', '#2a9d8f', '#fb8b24', '#8ab17d', '#ffffff'],
    confettiShapes: ['rect', 'circle', 'ribbon'],
  },
  {
    id: 'vivid',
    name: 'Festival',
    category: 'classic',
    colors: ['#ef4444', '#f59e0b', '#10b981', '#0ea5e9', '#6366f1', '#ec4899', '#84cc16', '#f97316'],
    pointerColor: '#ef4444',
    accentColor: '#6366f1',
    bezelStroke: 'rgba(99, 102, 241, 0.3)',
    pegColor: '#ffffff',
    arenaTint: 'radial-gradient(circle at 50% 45%, rgba(99, 102, 241, 0.08), transparent 68%)',
    confettiColors: ['#ef4444', '#f59e0b', '#10b981', '#0ea5e9', '#6366f1', '#ec4899', '#84cc16'],
    confettiShapes: ['rect', 'circle', 'ribbon'],
  },
  {
    id: 'monochrome',
    name: 'Ink & Paper',
    category: 'classic',
    colors: ['#18181b', '#e31c28', '#3f3f46', '#71717a', '#27272a', '#b91c1c', '#52525b', '#a1a1aa'],
    pointerColor: '#e31c28',
    accentColor: '#18181b',
    bezelStroke: 'rgba(24, 24, 27, 0.28)',
    pegColor: '#ffffff',
    arenaTint: 'radial-gradient(circle at 50% 45%, rgba(24, 24, 27, 0.06), transparent 68%)',
    confettiColors: ['#18181b', '#e31c28', '#71717a', '#e4e4e7', '#ffffff'],
    confettiShapes: ['rect', 'ribbon', 'circle'],
  },
  {
    id: 'christmas',
    name: 'Christmas',
    category: 'seasonal',
    colors: ['#b91c1c', '#14532d', '#d97706', '#991b1b', '#166534', '#fef3c7', '#064e3b', '#ca8a04'],
    pointerColor: '#b91c1c',
    accentColor: '#b91c1c',
    bezelStroke: '#ca8a04',
    pegColor: '#fde68a',
    arenaTint:
      'radial-gradient(circle at 50% 45%, rgba(20, 83, 45, 0.14), rgba(185, 28, 28, 0.06) 52%, transparent 74%)',
    confettiColors: ['#dc2626', '#15803d', '#fbbf24', '#fef3c7', '#ffffff'],
    confettiShapes: ['snowflake', 'circle', 'ribbon', 'star'],
  },
  {
    id: 'easter',
    name: 'Easter',
    category: 'seasonal',
    colors: ['#6ee7b7', '#c4b5fd', '#fde68a', '#7dd3fc', '#fbcfe8', '#fed7aa', '#ddd6fe', '#a7f3d0'],
    pointerColor: '#db2777',
    accentColor: '#9333ea',
    bezelStroke: '#c4b5fd',
    pegColor: '#fef9c3',
    arenaTint:
      'radial-gradient(circle at 50% 45%, rgba(196, 181, 253, 0.16), rgba(110, 231, 183, 0.08) 54%, transparent 74%)',
    confettiColors: ['#6ee7b7', '#c4b5fd', '#fde68a', '#7dd3fc', '#f9a8d4', '#fdba74'],
    confettiShapes: ['egg', 'circle', 'ribbon'],
  },
  {
    id: 'halloween',
    name: 'Halloween',
    category: 'seasonal',
    colors: ['#ea580c', '#18181b', '#6b21a8', '#d97706', '#27272a', '#7e22ce', '#9a3412', '#e7e5e4'],
    pointerColor: '#ea580c',
    accentColor: '#ea580c',
    bezelStroke: '#7e22ce',
    pegColor: '#fb923c',
    arenaTint:
      'radial-gradient(circle at 50% 45%, rgba(234, 88, 12, 0.14), rgba(107, 33, 168, 0.10) 54%, transparent 74%)',
    confettiColors: ['#f97316', '#7e22ce', '#facc15', '#18181b', '#c084fc'],
    confettiShapes: ['star', 'rect', 'circle', 'ribbon'],
  },
  {
    id: 'newyear',
    name: "New Year's",
    category: 'seasonal',
    colors: ['#0f172a', '#eab308', '#1e1b4b', '#cbd5e1', '#18181b', '#d97706', '#334155', '#f8fafc'],
    pointerColor: '#d97706',
    accentColor: '#0f172a',
    bezelStroke: '#eab308',
    pegColor: '#fde047',
    arenaTint:
      'radial-gradient(circle at 50% 45%, rgba(234, 179, 8, 0.16), rgba(15, 23, 42, 0.08) 54%, transparent 74%)',
    confettiColors: ['#facc15', '#fde047', '#e2e8f0', '#ffffff', '#1e293b', '#f59e0b'],
    confettiShapes: ['star', 'ribbon', 'circle'],
  },
];

const DEFAULT_NAMES = [
  'Alice',
  'Bob',
  'Charlie',
  'Diana',
  'Ethan',
  'Fiona',
  'George',
  'Hannah',
];

const COOKIE_KEY_NAMES = 'kfs_wheel_names';
const COOKIE_KEY_PREFS = 'kfs_wheel_prefs';
const STORAGE_KEY_NAMES = 'kfs_random_selector_names_v1';
const STORAGE_KEY_PREFS = 'kfs_random_selector_prefs_v1';

interface WinnerRecord {
  id: string;
  name: string;
  color: string;
  round: number;
  timestamp: string;
  removedFromWheel: boolean;
}

type SpinSpeed = 'fast' | 'normal' | 'dramatic';

const SPIN_CONFIG: Record<SpinSpeed, { label: string; durationMs: number; spins: number }> = {
  fast: { label: 'Fast (3s)', durationMs: 3000, spins: 5 },
  normal: { label: 'Normal (5s)', durationMs: 5000, spins: 8 },
  dramatic: { label: 'Dramatic (8s)', durationMs: 8000, spins: 12 },
};

function getContrastTextColor(hexColor: string): string {
  const hex = hexColor.replace('#', '');
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#141414' : '#ffffff';
}

function getCryptoRandomUnit(): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] / (0xffffffff + 1);
  }
  return Math.random();
}

function getSliceIndexAtTop(rotationDeg: number, count: number): number {
  if (count <= 0) return -1;
  const sliceDeg = 360 / count;
  const offsetFromTop = ((-rotationDeg % 360) + 360) % 360;
  return Math.floor(offsetFromTop / sliceDeg) % count;
}

function parseLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function setCookie(name: string, value: string, maxAgeSeconds = 60 * 60 * 24 * 365): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const encoded = encodeURIComponent(value);
    if (encoded.length > 3800) {
      return false;
    }
    document.cookie = `${name}=${encoded}; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax`;
    return true;
  } catch {
    return false;
  }
}

function stripListPrefix(line: string): { cleaned: string; hadPrefix: boolean } {
  const trimmed = line.trim();
  const stripped = trimmed
    .replace(/^(?:\d+[.)\]:\-]\s+|#\d+\s+|[-*•–—+]\s+|\[[ xX]?\]\s+)/, '')
    .trim();
  return {
    cleaned: stripped,
    hadPrefix: stripped !== trimmed && stripped.length > 0,
  };
}

function parseCsvRow(row: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (inQuotes && row[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function smartParseList(
  raw: string,
  fileName?: string
): { names: string[]; detectedFormat: string | null } {
  const trimmed = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!trimmed) return { names: [], detectedFormat: null };

  const lowerFile = (fileName || '').toLowerCase();

  // 1. Try JSON array / object extraction
  if (trimmed.startsWith('[') || trimmed.startsWith('{') || lowerFile.endsWith('.json')) {
    try {
      const parsed = JSON.parse(trimmed);
      let items: unknown[] | null = null;
      if (Array.isArray(parsed)) {
        items = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const candidate = obj.names || obj.participants || obj.entries || obj.items || obj.list;
        if (Array.isArray(candidate)) items = candidate;
      }
      if (items) {
        const names = items
          .map((item) => {
            if (typeof item === 'string') return item.trim();
            if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              const val = rec.name ?? rec.title ?? rec.label ?? rec.participant ?? Object.values(rec)[0];
              return typeof val === 'string' || typeof val === 'number' ? String(val).trim() : '';
            }
            return typeof item === 'number' ? String(item) : '';
          })
          .filter(Boolean);
        if (names.length > 0) {
          return { names, detectedFormat: 'JSON list' };
        }
      }
    } catch {
      // fall through to text parsing
    }
  }

  const lines = trimmed
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // 2. Single line with inline separators (comma, semicolon, tab, pipe)
  if (lines.length === 1) {
    const line = lines[0];
    const separators: Array<{ regex: RegExp; label: string }> = [
      { regex: /\t+/, label: 'tab-separated list' },
      { regex: /\s*;\s*/, label: 'semicolon-separated list' },
      { regex: /\s*\|\s*/, label: 'pipe-separated list' },
      { regex: /\s*,\s*/, label: 'comma-separated list' },
    ];
    for (const sep of separators) {
      if (sep.regex.test(line)) {
        const parts = line
          .split(sep.regex)
          .map((p) => stripListPrefix(p.replace(/^["']|["']$/g, '')).cleaned)
          .filter(Boolean);
        if (parts.length > 1) {
          return { names: parts, detectedFormat: sep.label };
        }
      }
    }
    const singlePrefix = stripListPrefix(line);
    if (singlePrefix.hadPrefix) {
      return { names: [singlePrefix.cleaned], detectedFormat: 'formatted item' };
    }
    return { names: [line], detectedFormat: null };
  }

  // 3. Multi-line spreadsheet / CSV / TSV
  const hasTabs = lines.some((l) => l.includes('\t'));
  const isCsvFile = lowerFile.endsWith('.csv') || lowerFile.endsWith('.tsv');
  const commaRows = lines.filter((l) => l.includes(','));

  if (hasTabs || (isCsvFile && commaRows.length > 0)) {
    const delimiter = hasTabs ? '\t' : ',';
    const parsedRows = lines.map((l) => parseCsvRow(l, delimiter).filter(Boolean));
    const headerCandidates = new Set([
      'name',
      'names',
      'participant',
      'participants',
      'entry',
      'entries',
      'player',
      'players',
      'person',
      'full name',
      'fullname',
    ]);
    const firstCell = (parsedRows[0]?.[0] || '').toLowerCase();
    const startIdx = headerCandidates.has(firstCell) ? 1 : 0;

    // If every row has multiple values and isn't clearly Name + Metadata columns (or single-row-like list), pick smartly:
    const maxCols = Math.max(...parsedRows.map((r) => r.length));
    let names: string[];
    if (maxCols >= 2 && startIdx === 0 && parsedRows.every((r) => r.length >= 2) && !isCsvFile) {
      // Clipboard copy from horizontal/grid spreadsheet cells -> flatten if few rows, else take column 0 if column 1 looks like numbers/emails
      const secondColLooksLikeMeta = parsedRows.some(
        (r) => r[1] && (/@/.test(r[1]) || /^\d+$/.test(r[1]))
      );
      names = secondColLooksLikeMeta
        ? parsedRows.map((r) => r[0]).filter(Boolean)
        : parsedRows.flat().filter(Boolean);
    } else if (isCsvFile && maxCols >= 2) {
      const colIdx = parsedRows[0]?.findIndex((c) => headerCandidates.has(c.toLowerCase())) ?? -1;
      const targetCol = colIdx >= 0 ? colIdx : 0;
      names = parsedRows
        .slice(startIdx)
        .map((r) => r[targetCol] || r[0] || '')
        .map((v) => v.trim())
        .filter(Boolean);
    } else {
      names = parsedRows
        .slice(startIdx)
        .flat()
        .map((v) => v.trim())
        .filter(Boolean);
    }

    if (names.length > 0) {
      return {
        names,
        detectedFormat: hasTabs ? 'spreadsheet columns' : 'CSV file',
      };
    }
  }

  // 4. Multi-line where lines themselves are comma/semicolon/pipe separated lists (e.g. wrapped paragraphs of comma names)
  const everyOrMostComma =
    commaRows.length >= Math.max(1, Math.floor(lines.length * 0.5)) &&
    lines.some((l) => l.split(',').filter((x) => x.trim()).length >= 2);
  if (everyOrMostComma) {
    const names = lines
      .flatMap((l) => l.split(/\s*,\s*/))
      .map((item) => stripListPrefix(item.replace(/^["']|["']$/g, '')).cleaned)
      .filter(Boolean);
    if (names.length > lines.length) {
      return { names, detectedFormat: 'comma-separated list' };
    }
  }

  // 5. Multi-line numbered or bulleted lists
  let strippedCount = 0;
  const cleanedLines = lines
    .map((l) => {
      const res = stripListPrefix(l);
      if (res.hadPrefix) strippedCount++;
      return res.cleaned;
    })
    .filter(Boolean);

  if (strippedCount > 0) {
    const isNumbered = lines.some((l) => /^(?:\d+[.)\]:\-]\s+|#\d+\s+)/.test(l));
    return {
      names: cleanedLines,
      detectedFormat: isNumbered ? 'numbered list' : 'bulleted list',
    };
  }

  return { names: cleanedLines, detectedFormat: 'line list' };
}

function loadInitialRawText(): { text: string; fromCookie: boolean } {
  // 1. Cookie primary
  const cookieVal = getCookie(COOKIE_KEY_NAMES);
  if (cookieVal !== null) {
    try {
      const parsed = JSON.parse(cookieVal);
      if (Array.isArray(parsed)) {
        return { text: parsed.map((x) => String(x)).join('\n'), fromCookie: true };
      }
    } catch {
      if (cookieVal.trim().length > 0) {
        return { text: cookieVal, fromCookie: true };
      }
    }
  }
  // 2. Fallback to localStorage (e.g., if an uploaded list exceeded the 4KB cookie limit)
  try {
    const saved = localStorage.getItem(STORAGE_KEY_NAMES);
    if (saved !== null) return { text: saved, fromCookie: false };
  } catch {
    // ignore storage failure
  }
  return { text: DEFAULT_NAMES.join('\n'), fromCookie: false };
}

function loadInitialPrefs(): Partial<{
  paletteId: string;
  soundEnabled: boolean;
  removeAfterWin: boolean;
  spinSpeed: SpinSpeed;
}> {
  const cookieVal = getCookie(COOKIE_KEY_PREFS);
  if (cookieVal) {
    try {
      return JSON.parse(cookieVal);
    } catch {
      // ignore
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFS);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  shape: ConfettiShape;
  alpha: number;
  tiltAngle: number;
  tiltSpeed: number;
}

export default function RandomSelector() {
  const initialData = useMemo(() => loadInitialRawText(), []);
  const initialPrefs = useMemo(() => loadInitialPrefs(), []);

  const [rawText, setRawText] = useState<string>(initialData.text);
  const [cookieSaved, setCookieSaved] = useState<boolean>(initialData.fromCookie);

  const [quickAddName, setQuickAddName] = useState('');
  const [paletteId, setPaletteId] = useState<string>(
    initialPrefs.paletteId && WHEEL_PALETTES.some((p) => p.id === initialPrefs.paletteId)
      ? initialPrefs.paletteId
      : 'editorial'
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    typeof initialPrefs.soundEnabled === 'boolean' ? initialPrefs.soundEnabled : true
  );
  const [removeAfterWin, setRemoveAfterWin] = useState<boolean>(
    typeof initialPrefs.removeAfterWin === 'boolean' ? initialPrefs.removeAfterWin : false
  );
  const [spinSpeed, setSpinSpeed] = useState<SpinSpeed>(
    initialPrefs.spinSpeed && initialPrefs.spinSpeed in SPIN_CONFIG
      ? initialPrefs.spinSpeed
      : 'normal'
  );

  const [isSpinning, setIsSpinning] = useState(false);
  const [activePointerName, setActivePointerName] = useState<string>('');
  const [winner, setWinner] = useState<WinnerRecord | null>(null);
  const [showWinnerModal, setShowWinnerModal] = useState(false);
  const [history, setHistory] = useState<WinnerRecord[]>([]);
  const [copiedWinner, setCopiedWinner] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isWheelFullscreen, setIsWheelFullscreen] = useState(false);
  const [importNotice, setImportNotice] = useState<{
    message: string;
    previousText: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);

  const entries = useMemo(() => parseLines(rawText), [rawText]);
  const palette = useMemo(
    () => WHEEL_PALETTES.find((p) => p.id === paletteId) || WHEEL_PALETTES[0],
    [paletteId]
  );

  // Check if textarea contains inline delimiters, bullets, or numbering that can be auto-formatted
  const detectedInlineFormat = useMemo(() => {
    const lines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return null;
    if (rawText.trim().startsWith('[') || rawText.trim().startsWith('{')) return 'JSON list';
    if (lines.some((l) => /^(?:\d+[.)\]:\-]\s+|[-*•–—]\s+)/.test(l))) return 'bulleted/numbered list';
    if (lines.some((l) => l.includes('\t'))) return 'tab-separated list';
    if (lines.some((l) => l.includes(';') && l.split(';').filter((x) => x.trim()).length > 1)) {
      return 'semicolon-separated list';
    }
    if (lines.some((l) => l.includes(',') && l.split(',').filter((x) => x.trim()).length > 1)) {
      return 'comma-separated list';
    }
    return null;
  }, [rawText]);

  // Refs for 60fps imperative SVG rotation, clapper physics, confetti canvas, and audio
  const wheelGroupRef = useRef<SVGGElement | null>(null);
  const clapperRef = useRef<HTMLDivElement | null>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const confettiAnimRef = useRef<number | null>(null);
  const clapperTimeoutRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTickTimeRef = useRef<number>(0);
  const particlesRef = useRef<ConfettiParticle[]>([]);

  const enterWheelFullscreen = useCallback(async () => {
    setIsWheelFullscreen(true);
    try {
      if (pageContainerRef.current && !document.fullscreenElement && pageContainerRef.current.requestFullscreen) {
        await pageContainerRef.current.requestFullscreen();
      }
    } catch {
      // Fall back gracefully to fixed full-viewport theater mode when native fullscreen is blocked (e.g. iframe)
    }
  }, []);

  const exitWheelFullscreen = useCallback(async () => {
    setIsWheelFullscreen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore exit errors
    }
  }, []);

  const toggleWheelFullscreen = useCallback(() => {
    if (isWheelFullscreen) {
      void exitWheelFullscreen();
    } else {
      void enterWheelFullscreen();
    }
  }, [isWheelFullscreen, enterWheelFullscreen, exitWheelFullscreen]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsWheelFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!isWheelFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isWheelFullscreen]);

  // Persist names & prefs to cookies (plus localStorage mirror for large lists)
  useEffect(() => {
    const names = parseLines(rawText);
    const savedToCookie = setCookie(COOKIE_KEY_NAMES, JSON.stringify(names));
    if (!savedToCookie && typeof document !== 'undefined') {
      document.cookie = `${COOKIE_KEY_NAMES}=; Max-Age=0; Path=/; SameSite=Lax`;
    }
    setCookieSaved(savedToCookie);
    try {
      localStorage.setItem(STORAGE_KEY_NAMES, rawText);
    } catch {
      // ignore
    }
  }, [rawText]);

  useEffect(() => {
    const prefsJson = JSON.stringify({ paletteId, soundEnabled, removeAfterWin, spinSpeed });
    setCookie(COOKIE_KEY_PREFS, prefsJson);
    try {
      localStorage.setItem(STORAGE_KEY_PREFS, prefsJson);
    } catch {
      // ignore
    }
  }, [paletteId, soundEnabled, removeAfterWin, spinSpeed]);

  // Cleanup animation loops on unmount
  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (confettiAnimRef.current) cancelAnimationFrame(confettiAnimRef.current);
      if (clapperTimeoutRef.current) window.clearTimeout(clapperTimeoutRef.current);
    };
  }, []);

  // Keep active pointer preview updated when entries or resting rotation change
  useEffect(() => {
    if (!isSpinning) {
      if (entries.length === 0) {
        setActivePointerName('');
      } else {
        const idx = getSliceIndexAtTop(rotationRef.current, entries.length);
        setActivePointerName(entries[idx] || entries[0]);
      }
    }
  }, [entries, isSpinning]);

  const getAudioCtx = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    try {
      if (!audioCtxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playTickSound = useCallback(
    (overrideThemeId?: string) => {
      if (!soundEnabled) return;
      const nowMs = performance.now();
      if (!overrideThemeId && nowMs - lastTickTimeRef.current < 28) return; // avoid clipping on ultra-fast spins
      lastTickTimeRef.current = nowMs;

      const ctx = getAudioCtx();
      if (!ctx) return;
      const themeId = overrideThemeId || palette.id;

      try {
        const t = ctx.currentTime;

        if (themeId === 'christmas') {
          // Delicate sleigh-bell metallic jingle tick
          [2480, 3720].forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);
            gain.gain.setValueAtTime(idx === 0 ? 0.06 : 0.04, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + 0.065);
          });
        } else if (themeId === 'easter') {
          // Playful spring marimba pluck
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(760, t);
          osc.frequency.exponentialRampToValueAtTime(1120, t + 0.026);
          gain.gain.setValueAtTime(0.11, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.052);
        } else if (themeId === 'halloween') {
          // Hollow haunted wooden bone-knock
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(380, t);
          osc.frequency.exponentialRampToValueAtTime(115, t + 0.042);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(750, t);
          gain.gain.setValueAtTime(0.09, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.05);
        } else if (themeId === 'newyear') {
          // Crisp crystal glass countdown tick
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1760, t);
          osc.frequency.exponentialRampToValueAtTime(1320, t + 0.036);
          gain.gain.setValueAtTime(0.08, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.05);
        } else {
          // Default / classic theme wooden peg tick (unchanged)
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(920, t);
          osc.frequency.exponentialRampToValueAtTime(260, t + 0.032);
          gain.gain.setValueAtTime(0.11, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.04);
        }
      } catch {
        // ignore audio error
      }
    },
    [soundEnabled, getAudioCtx, palette.id]
  );

  const playWinChime = useCallback(() => {
    if (!soundEnabled) return;
    const ctx = getAudioCtx();
    if (!ctx) return;
    const themeId = palette.id;

    try {
      const t0 = ctx.currentTime;

      if (themeId === 'christmas') {
        // Festive Christmas bells flourish (E5-E5-E5-G5-C6 + bright octave bell)
        const pattern = [
          { freq: 659.25, delay: 0, dur: 0.22 },
          { freq: 659.25, delay: 0.14, dur: 0.22 },
          { freq: 659.25, delay: 0.28, dur: 0.3 },
          { freq: 783.99, delay: 0.44, dur: 0.35 },
          { freq: 1046.5, delay: 0.6, dur: 0.75 },
        ];
        pattern.forEach(({ freq, delay, dur }) => {
          [1, 2].forEach((mult, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            const start = t0 + delay;
            osc.frequency.setValueAtTime(freq * mult, start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(idx === 0 ? 0.13 : 0.05, start + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + dur + 0.05);
          });
        });
      } else if (themeId === 'easter') {
        // Bright spring marimba/harp cascade (F5 A5 C6 D6 F6)
        const notes = [698.46, 880.0, 1046.5, 1174.66, 1396.91];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          const start = t0 + idx * 0.075;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.55);
        });
      } else if (themeId === 'halloween') {
        // Spooky pipe-organ minor diminished flourish (A4 C5 Eb5 F#5 A5)
        const notes = [440.0, 523.25, 622.25, 739.99, 880.0];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          const start = t0 + idx * 0.11;
          const isLast = idx === notes.length - 1;
          const dur = isLast ? 0.9 : 0.35;
          osc.frequency.setValueAtTime(freq, start);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1400, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.09, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + dur + 0.05);
        });
      } else if (themeId === 'newyear') {
        // Midnight fanfare (G4 C5 E5 G5 C6) + celebratory crystal sparkles
        const fanfare = [392.0, 523.25, 659.25, 783.99, 1046.5];
        fanfare.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          const start = t0 + idx * 0.09;
          const dur = idx === fanfare.length - 1 ? 0.85 : 0.35;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + dur + 0.05);
        });
        [1567.98, 2093.0, 2637.02].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          const start = t0 + 0.52 + idx * 0.09;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.06, start + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.5);
        });
      } else {
        // Default / classic theme chime (unchanged)
        const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          const start = t0 + idx * 0.085;
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 0.6);
        });
      }
    } catch {
      // ignore audio error
    }
  }, [soundEnabled, getAudioCtx, palette.id]);

  const launchConfetti = useCallback((accentHex?: string) => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = confettiCanvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const confettiColors = accentHex
      ? [accentHex, ...palette.confettiColors.filter((c) => c.toLowerCase() !== accentHex.toLowerCase())]
      : palette.confettiColors;

    const newParticles: ConfettiParticle[] = [];
    const spawnBurst = (originX: number, originY: number, angleMin: number, angleMax: number, count: number) => {
      const shapes = palette.confettiShapes;
      for (let i = 0; i < count; i++) {
        const angle = angleMin + Math.random() * (angleMax - angleMin);
        const speed = 7 + Math.random() * 14;
        newParticles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 3,
          size: 5 + Math.random() * 6,
          color: confettiColors[Math.floor(Math.random() * confettiColors.length)],
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.25,
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          alpha: 1,
          tiltAngle: Math.random() * Math.PI,
          tiltSpeed: 0.06 + Math.random() * 0.08,
        });
      }
    };

    const w = window.innerWidth;
    const h = window.innerHeight;
    // Left, center-top, and right celebratory bursts
    spawnBurst(w * 0.15, h * 0.65, -Math.PI * 0.45, -Math.PI * 0.15, 55);
    spawnBurst(w * 0.85, h * 0.65, -Math.PI * 0.85, -Math.PI * 0.55, 55);
    spawnBurst(w * 0.5, h * 0.38, -Math.PI * 0.95, -Math.PI * 0.05, 80);

    particlesRef.current = [...particlesRef.current, ...newParticles];

    if (confettiAnimRef.current) cancelAnimationFrame(confettiAnimRef.current);

    const tick = () => {
      const curCanvas = confettiCanvasRef.current;
      if (!curCanvas) return;
      const curCtx = curCanvas.getContext('2d');
      if (!curCtx) return;

      const curDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (curCanvas.width !== window.innerWidth * curDpr || curCanvas.height !== window.innerHeight * curDpr) {
        curCanvas.width = window.innerWidth * curDpr;
        curCanvas.height = window.innerHeight * curDpr;
      }

      curCtx.setTransform(curDpr, 0, 0, curDpr, 0, 0);
      curCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      const alive: ConfettiParticle[] = [];
      for (const p of particlesRef.current) {
        p.vy += 0.34; // gravity
        p.vx *= 0.988; // air drag
        p.vy *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vr;
        p.tiltAngle += p.tiltSpeed;

        if (p.y > window.innerHeight * 0.82) {
          p.alpha -= 0.025;
        }

        if (p.alpha > 0.02 && p.y < window.innerHeight + 60) {
          alive.push(p);
          curCtx.save();
          curCtx.globalAlpha = Math.max(0, p.alpha);
          curCtx.translate(p.x, p.y);
          curCtx.rotate(p.rotation);
          curCtx.scale(Math.cos(p.tiltAngle), 1);
          curCtx.fillStyle = p.color;
          curCtx.strokeStyle = p.color;

          if (p.shape === 'circle') {
            curCtx.beginPath();
            curCtx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
            curCtx.fill();
          } else if (p.shape === 'ribbon') {
            curCtx.fillRect(-p.size * 0.35, -p.size, p.size * 0.7, p.size * 2);
          } else if (p.shape === 'star') {
            const outerR = p.size * 0.82;
            const innerR = p.size * 0.34;
            curCtx.beginPath();
            for (let s = 0; s < 10; s++) {
              const r = s % 2 === 0 ? outerR : innerR;
              const a = (s * Math.PI) / 5 - Math.PI / 2;
              if (s === 0) curCtx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
              else curCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            curCtx.closePath();
            curCtx.fill();
          } else if (p.shape === 'snowflake') {
            const r = p.size * 0.8;
            curCtx.lineWidth = 1.6;
            curCtx.lineCap = 'round';
            curCtx.beginPath();
            for (let aIdx = 0; aIdx < 3; aIdx++) {
              const a = (aIdx * Math.PI) / 3;
              curCtx.moveTo(Math.cos(a) * -r, Math.sin(a) * -r);
              curCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            curCtx.stroke();
          } else if (p.shape === 'egg') {
            curCtx.beginPath();
            curCtx.ellipse(0, 0, p.size * 0.52, p.size * 0.74, 0, 0, Math.PI * 2);
            curCtx.fill();
          } else {
            curCtx.fillRect(-p.size * 0.6, -p.size * 0.4, p.size * 1.2, p.size * 0.8);
          }
          curCtx.restore();
        }
      }

      particlesRef.current = alive;
      if (alive.length > 0) {
        confettiAnimRef.current = requestAnimationFrame(tick);
      } else {
        curCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        confettiAnimRef.current = null;
      }
    };

    confettiAnimRef.current = requestAnimationFrame(tick);
  }, [palette.confettiColors, palette.confettiShapes]);

  const triggerClapperKick = useCallback(() => {
    const el = clapperRef.current;
    if (!el) return;
    el.style.transform = 'translateX(-50%) rotate(-24deg)';
    if (clapperTimeoutRef.current) window.clearTimeout(clapperTimeoutRef.current);
    clapperTimeoutRef.current = window.setTimeout(() => {
      if (clapperRef.current) {
        clapperRef.current.style.transform = 'translateX(-50%) rotate(0deg)';
      }
    }, 65);
  }, []);

  const removeEntryByName = useCallback((nameToRemove: string) => {
    setRawText((prev) => {
      const lines = parseLines(prev);
      const idx = lines.findIndex((n) => n === nameToRemove);
      if (idx === -1) return prev;
      lines.splice(idx, 1);
      return lines.join('\n');
    });
  }, []);

  const handleSpin = useCallback(() => {
    if (isSpinning || entries.length === 0) return;

    // Close previous modal if open
    setShowWinnerModal(false);
    setCopiedWinner(false);

    // Warm audio context inside user gesture
    getAudioCtx();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const cfg = SPIN_CONFIG[spinSpeed];
    const durationMs = prefersReduced ? 450 : cfg.durationMs;
    const totalFullSpins = prefersReduced ? 1 : cfg.spins;

    // Pick a truly uniform random target angle inside a slice (avoid landing directly on boundary line)
    const sliceDeg = 360 / entries.length;
    let randomOffset = getCryptoRandomUnit() * 360;
    const remainder = randomOffset % sliceDeg;
    if (entries.length > 1 && (remainder < 0.6 || remainder > sliceDeg - 0.6)) {
      randomOffset += sliceDeg * 0.25;
    }

    const startAngle = rotationRef.current;
    const currentNormalized = ((startAngle % 360) + 360) % 360;
    const deltaRemainder = ((randomOffset - currentNormalized) % 360 + 360) % 360;
    const totalDelta = totalFullSpins * 360 + deltaRemainder;
    const endAngle = startAngle + totalDelta;

    const currentEntries = [...entries];
    const currentPaletteColors = [...palette.colors];
    const count = currentEntries.length;

    setIsSpinning(true);
    let lastSliceIdx = getSliceIndexAtTop(startAngle, count);
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth quintic/quartic ease-out for suspenseful deceleration
      const eased = 1 - Math.pow(1 - t, 4.2);
      const currentAngle = startAngle + totalDelta * eased;

      rotationRef.current = currentAngle;
      if (wheelGroupRef.current) {
        wheelGroupRef.current.style.transform = `rotate(${currentAngle}deg)`;
      }

      const sliceIdx = getSliceIndexAtTop(currentAngle, count);
      if (sliceIdx !== lastSliceIdx) {
        lastSliceIdx = sliceIdx;
        setActivePointerName(currentEntries[sliceIdx] || '');
        if (!prefersReduced) {
          triggerClapperKick();
          playTickSound();
        }
      }

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        rotationRef.current = endAngle % 360;
        if (wheelGroupRef.current) {
          wheelGroupRef.current.style.transform = `rotate(${rotationRef.current}deg)`;
        }
        const finalIdx = getSliceIndexAtTop(rotationRef.current, count);
        const winningName = currentEntries[finalIdx] || currentEntries[0];
        const winningColor = currentPaletteColors[finalIdx % currentPaletteColors.length];

        const record: WinnerRecord = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: winningName,
          color: winningColor,
          round: history.length + 1,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          removedFromWheel: removeAfterWin,
        };

        setIsSpinning(false);
        setActivePointerName(winningName);
        setWinner(record);
        setShowWinnerModal(true);
        setHistory((prev) => [record, ...prev]);

        if (removeAfterWin) {
          removeEntryByName(winningName);
        }

        playWinChime();
        launchConfetti(winningColor);
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [
    isSpinning,
    entries,
    spinSpeed,
    palette.colors,
    history.length,
    removeAfterWin,
    getAudioCtx,
    triggerClapperKick,
    playTickSound,
    playWinChime,
    launchConfetti,
    removeEntryByName,
  ]);

  // Keyboard shortcut: Spacebar spins, Escape closes modal or exits wheel fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inEditable =
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;
      if (!inEditable && (e.code === 'Space' || e.key === ' ') && !showWinnerModal) {
        e.preventDefault();
        handleSpin();
      } else if (e.key === 'Escape') {
        if (showWinnerModal) {
          setShowWinnerModal(false);
        } else if (isWheelFullscreen) {
          void exitWheelFullscreen();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSpin, showWinnerModal, isWheelFullscreen, exitWheelFullscreen]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickAddName.trim();
    if (!trimmed) return;
    setRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${trimmed}` : trimmed));
    setQuickAddName('');
  };

  const handleShuffle = () => {
    if (isSpinning || entries.length < 2) return;
    const copy = [...entries];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(getCryptoRandomUnit() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setRawText(copy.join('\n'));
  };

  const handleSortAZ = () => {
    if (isSpinning || entries.length < 2) return;
    const copy = [...entries].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    setRawText(copy.join('\n'));
  };

  const handleAutoFormatList = () => {
    if (isSpinning) return;
    const { names, detectedFormat } = smartParseList(rawText);
    if (names.length > 0) {
      const prev = rawText;
      setRawText(names.join('\n'));
      setImportNotice({
        message: `Auto-formatted ${detectedFormat || 'list'} (${names.length} ${names.length === 1 ? 'name' : 'names'})`,
        previousText: prev,
      });
    }
  };

  const handleQuickAddPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (isSpinning) return;
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const { names, detectedFormat } = smartParseList(pasted);
    if (names.length > 1 || (detectedFormat && detectedFormat !== 'formatted item')) {
      e.preventDefault();
      const prev = rawText;
      setRawText((cur) => (cur.trim() ? `${cur.trimEnd()}\n${names.join('\n')}` : names.join('\n')));
      setQuickAddName('');
      setImportNotice({
        message: `Detected ${detectedFormat || 'list'} · added ${names.length} names`,
        previousText: prev,
      });
    }
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (isSpinning) return;
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const { names, detectedFormat } = smartParseList(pasted);
    // Auto-format whenever paste has structured separators/bullets/JSON/tabs/commas
    if (
      detectedFormat &&
      detectedFormat !== 'line list' &&
      names.length > 0
    ) {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart ?? rawText.length;
      const end = target.selectionEnd ?? rawText.length;
      const before = rawText.slice(0, start);
      const after = rawText.slice(end);
      const insertion = names.join('\n');
      const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
      const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
      const next =
        before +
        (needsLeadingNewline ? '\n' : '') +
        insertion +
        (needsTrailingNewline ? '\n' : '') +
        after;
      const prev = rawText;
      setRawText(next);
      setImportNotice({
        message: `Detected ${detectedFormat} · ${names.length} ${names.length === 1 ? 'name' : 'names'}`,
        previousText: prev,
      });
    }
  };

  const importFileContent = async (file: File) => {
    if (isSpinning) return;
    try {
      const content = await file.text();
      const { names, detectedFormat } = smartParseList(content, file.name);
      if (names.length === 0) {
        setImportNotice({
          message: `No names found in "${file.name}"`,
          previousText: null,
        });
        return;
      }
      const prev = rawText;
      setRawText(names.join('\n'));
      setImportNotice({
        message: `Loaded ${names.length} ${names.length === 1 ? 'name' : 'names'} from ${file.name}${detectedFormat ? ` (${detectedFormat})` : ''}`,
        previousText: prev,
      });
    } catch {
      setImportNotice({
        message: `Could not read "${file.name}"`,
        previousText: null,
      });
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await importFileContent(file);
  };

  const handleDownloadFile = () => {
    if (entries.length === 0) return;
    const content = entries.join('\n') + '\n';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wheel-names.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleResetDemo = () => {
    if (isSpinning) return;
    const prev = rawText;
    setRawText(DEFAULT_NAMES.join('\n'));
    setImportNotice({ message: 'Loaded sample names', previousText: prev });
  };

  const handleRestoreWinner = (record: WinnerRecord) => {
    setRawText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${record.name}` : record.name));
    setHistory((prev) =>
      prev.map((item) => (item.id === record.id ? { ...item, removedFromWheel: false } : item))
    );
  };

  const handleRemoveWinnerFromModal = () => {
    if (!winner) return;
    if (!winner.removedFromWheel) {
      removeEntryByName(winner.name);
      setHistory((prev) =>
        prev.map((item) => (item.id === winner.id ? { ...item, removedFromWheel: true } : item))
      );
      setWinner((prev) => (prev ? { ...prev, removedFromWheel: true } : prev));
    }
    setShowWinnerModal(false);
  };

  const handleCopyWinner = async () => {
    if (!winner) return;
    try {
      await navigator.clipboard.writeText(winner.name);
      setCopiedWinner(true);
      window.setTimeout(() => setCopiedWinner(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  // Compute SVG wheel geometry (viewBox 0 0 500 500, center 250,250, radius 224)
  const wheelSlices = useMemo(() => {
    const cx = 250;
    const cy = 250;
    const r = 224;
    const count = entries.length;
    if (count === 0) return [];

    const sliceDeg = 360 / count;
    // Dynamic font size so labels stay crisp even for large lists
    const fontSize =
      count <= 6 ? 18 : count <= 10 ? 15.5 : count <= 16 ? 13 : count <= 24 ? 11 : count <= 36 ? 9 : 7.5;
    const maxChars =
      count <= 8 ? 16 : count <= 16 ? 14 : count <= 28 ? 11 : 9;

    return entries.map((name, i) => {
      const startDeg = i * sliceDeg - 90;
      const endDeg = (i + 1) * sliceDeg - 90;
      const midDeg = startDeg + sliceDeg / 2;

      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;

      const x1 = cx + r * Math.cos(startRad);
      const y1 = cy + r * Math.sin(startRad);
      const x2 = cx + r * Math.cos(endRad);
      const y2 = cy + r * Math.sin(endRad);
      const largeArcFlag = sliceDeg > 180 ? 1 : 0;

      const pathData = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArcFlag} 1 ${x2} ${y2} Z`;
      const fillColor = palette.colors[i % palette.colors.length];
      const textColor = getContrastTextColor(fillColor);
      const label = name.length > maxChars ? `${name.slice(0, maxChars - 1)}…` : name;

      // Peg position at boundary startRad
      const pegX = cx + (r - 6) * Math.cos(startRad);
      const pegY = cy + (r - 6) * Math.sin(startRad);

      return {
        index: i,
        name,
        label,
        pathData,
        fillColor,
        textColor,
        midDeg,
        fontSize,
        pegX,
        pegY,
      };
    });
  }, [entries, palette.colors]);

  return (
    <div
      ref={pageContainerRef}
      className="min-h-screen bg-paper pt-24 sm:pt-28 pb-20 px-4 sm:px-6 lg:px-8"
    >
      {/* Confetti overlay canvas */}
      <canvas
        ref={confettiCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[80]"
      />

      <div className="max-w-7xl mx-auto space-y-8">
        {/* Page Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-ink/10 pb-6">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              Tools
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-serif text-ink tracking-tight [text-wrap:balance]">
              Random Wheel Selector
            </h1>
            <p className="text-sm sm:text-base text-ink/65">
              Enter names, customize the wheel, and spin to pick a winner with confetti.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              aria-label={soundEnabled ? 'Mute wheel sounds' : 'Unmute wheel sounds'}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {soundEnabled ? <Volume2 size={15} className="text-accent" /> : <VolumeX size={15} className="text-ink/50" />}
              <span>{soundEnabled ? 'Sound On' : 'Sound Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => launchConfetti(winner?.color)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles size={15} className="text-accent" />
              <span>Confetti</span>
            </button>
          </div>
        </header>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left / Dominant Focal Anchor: Wheel Arena */}
          <section
            aria-label="Spinning Wheel"
            style={{ backgroundImage: palette.arenaTint }}
            className={
              isWheelFullscreen
                ? 'fixed inset-0 z-[65] bg-paper p-4 sm:p-8 flex flex-col items-center justify-between gap-4 overflow-y-auto'
                : 'lg:col-span-7 bg-surface rounded-3xl border border-ink/10 p-6 sm:p-8 flex flex-col items-center justify-between gap-6'
            }
          >
            {/* Top Live Readout Bar & Fullscreen Toggle */}
            <div
              className={`w-full flex flex-wrap items-center justify-between gap-3 text-xs text-ink/60 ${
                isWheelFullscreen ? 'max-w-5xl mx-auto' : ''
              }`}
            >
              <div className="flex items-center gap-2 tabular-nums">
                <span className="font-semibold text-ink">{entries.length}</span>
                <span>{entries.length === 1 ? 'entry' : 'entries'}</span>
                <span aria-hidden="true">·</span>
                <span>{isSpinning ? 'Spinning…' : entries.length > 0 ? 'Ready to spin' : 'Add names to start'}</span>
              </div>

              <div className="flex items-center gap-3 ml-auto">
                {activePointerName && (
                  <div className="text-xs font-medium text-ink truncate max-w-[180px] sm:max-w-xs">
                    Pointer: <span className="font-semibold text-accent">{activePointerName}</span>
                  </div>
                )}

                {isWheelFullscreen && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSoundEnabled((v) => !v)}
                      aria-label={soundEnabled ? 'Mute wheel sounds' : 'Unmute wheel sounds'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {soundEnabled ? <Volume2 size={14} className="text-accent" /> : <VolumeX size={14} className="text-ink/50" />}
                      <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => launchConfetti(winner?.color)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Sparkles size={14} className="text-accent" />
                      <span className="hidden sm:inline">Confetti</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={toggleWheelFullscreen}
                  aria-label={isWheelFullscreen ? 'Exit fullscreen wheel' : 'View wheel in fullscreen'}
                  title={isWheelFullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen wheel'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink hover:border-accent/50 hover:text-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isWheelFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  <span>{isWheelFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
                </button>
              </div>
            </div>

            {/* The Wheel Stage */}
            <div
              className={`relative aspect-square flex items-center justify-center my-2 select-none ${
                isWheelFullscreen
                  ? 'w-[min(86vw,64vh)] sm:w-[min(78vw,68vh)] max-w-[680px]'
                  : 'w-full max-w-[460px]'
              }`}
            >
              {/* Top 12-o'clock Clapper Pointer */}
              <div
                ref={clapperRef}
                style={{
                  transform: 'translateX(-50%) rotate(0deg)',
                  transformOrigin: '50% 8px',
                  transition: 'transform 70ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="absolute -top-2.5 left-1/2 z-30 pointer-events-none drop-shadow-md"
              >
                <svg width="36" height="44" viewBox="0 0 36 44" aria-hidden="true">
                  <path
                    d="M18 42 L4 12 C2.5 8.5 5 3 9.5 3 L26.5 3 C31 3 33.5 8.5 32 12 Z"
                    fill={palette.pointerColor}
                    stroke="#ffffff"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <circle cx="18" cy="11" r="3.5" fill="#ffffff" />
                </svg>
              </div>

              {/* SVG Wheel */}
              <svg
                viewBox="0 0 500 500"
                className="w-full h-full drop-shadow-xl"
                role="img"
                aria-label={`Prize wheel with ${entries.length} entries`}
              >
                {/* Outer metallic bezel */}
                <circle
                  cx="250"
                  cy="250"
                  r="242"
                  className="fill-paper"
                  stroke={palette.bezelStroke}
                  strokeWidth="4"
                />
                <circle
                  cx="250"
                  cy="250"
                  r="231"
                  fill="none"
                  className="stroke-ink/10"
                  strokeWidth="1.5"
                />

                {/* Rotating wheel group */}
                <g
                  ref={wheelGroupRef}
                  style={{
                    transform: `rotate(${rotationRef.current}deg)`,
                    transformOrigin: '250px 250px',
                    willChange: 'transform',
                  }}
                >
                  {entries.length === 0 ? (
                    <g>
                      <circle cx="250" cy="250" r="224" className="fill-ink/5 stroke-ink/15" strokeWidth="2" />
                      <text
                        x="250"
                        y="205"
                        textAnchor="middle"
                        className="fill-ink/45 text-sm font-medium"
                      >
                        Add names on the right
                      </text>
                    </g>
                  ) : entries.length === 1 ? (
                    <g>
                      <circle
                        cx="250"
                        cy="250"
                        r="224"
                        fill={palette.colors[0]}
                        stroke="#ffffff"
                        strokeOpacity="0.45"
                        strokeWidth="2"
                      />
                      <text
                        x="250"
                        y="145"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={getContrastTextColor(palette.colors[0])}
                        fontSize="22"
                        fontWeight="700"
                        style={{ fontFamily: 'var(--font-sans)' }}
                      >
                        {entries[0].length > 22 ? `${entries[0].slice(0, 21)}…` : entries[0]}
                      </text>
                    </g>
                  ) : (
                    wheelSlices.map((slice) => (
                      <g key={`${slice.index}-${slice.name}`}>
                        <path
                          d={slice.pathData}
                          fill={slice.fillColor}
                          stroke="#ffffff"
                          strokeOpacity="0.4"
                          strokeWidth="1.5"
                        />
                        <text
                          x="250"
                          y="250"
                          fill={slice.textColor}
                          fontSize={slice.fontSize}
                          fontWeight="600"
                          textAnchor="end"
                          dominantBaseline="central"
                          transform={`rotate(${slice.midDeg} 250 250) translate(206 0)`}
                          style={{ fontFamily: 'var(--font-sans)' }}
                        >
                          {slice.label}
                        </text>
                      </g>
                    ))
                  )}

                  {/* Outer rim pegs */}
                  {entries.length > 1 &&
                    wheelSlices.map((slice) => (
                      <circle
                        key={`peg-${slice.index}`}
                        cx={slice.pegX}
                        cy={slice.pegY}
                        r="3.2"
                        fill={palette.pegColor}
                        fillOpacity="0.92"
                        stroke="#141414"
                        strokeOpacity="0.28"
                        strokeWidth="1"
                      />
                    ))}
                </g>

                {/* Subtle center ring */}
                <circle
                  cx="250"
                  cy="250"
                  r="48"
                  className="fill-paper"
                  stroke={palette.bezelStroke}
                  strokeWidth="3.5"
                />
              </svg>

              {/* Interactive Center Hub Spin Button */}
              <button
                type="button"
                onClick={handleSpin}
                disabled={isSpinning || entries.length === 0}
                aria-label="Spin the wheel"
                style={
                  entries.length > 0 && !isSpinning
                    ? {
                        backgroundColor: palette.accentColor,
                        color: getContrastTextColor(palette.accentColor),
                      }
                    : undefined
                }
                className={`absolute z-20 w-20 h-20 sm:w-22 sm:h-22 rounded-full flex flex-col items-center justify-center font-bold uppercase tracking-widest text-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 ${
                  entries.length === 0
                    ? 'bg-ink/20 text-ink/40 cursor-not-allowed'
                    : isSpinning
                    ? 'bg-ink text-paper scale-95 cursor-wait'
                    : 'shadow-lg hover:scale-105 active:scale-95'
                }`}
              >
                <Play size={18} className={isSpinning ? 'opacity-50' : 'ml-0.5'} />
                <span className="mt-0.5 text-[10px]">{isSpinning ? 'Wait' : 'Spin'}</span>
              </button>
            </div>

            {/* Latest Winner Inline Strip & Primary CTA */}
            <div
              className={`w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-ink/10 ${
                isWheelFullscreen ? 'max-w-5xl mx-auto' : ''
              }`}
            >
              {winner ? (
                <button
                  type="button"
                  onClick={() => setShowWinnerModal(true)}
                  className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-paper border border-ink/10 text-left hover:border-accent/50 transition-colors cursor-pointer min-w-0"
                >
                  <Trophy size={17} className="text-accent shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-ink/50 tabular-nums">
                      Round {winner.round} winner
                    </div>
                    <div className="text-sm font-semibold text-ink truncate">
                      {winner.name}
                    </div>
                  </div>
                </button>
              ) : (
                <div className="text-xs text-ink/50 flex items-center gap-2 px-1">
                  <Dices size={15} className="text-ink/40 shrink-0" />
                  <span>Press Spin or Spacebar to pick a random winner.</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleSpin}
                disabled={isSpinning || entries.length === 0}
                className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  entries.length === 0 || isSpinning
                    ? 'bg-ink/15 text-ink/40 cursor-not-allowed'
                    : 'bg-accent text-white hover:bg-accent/90 shadow-md shadow-accent/20'
                }`}
              >
                <Play size={16} />
                <span>{isSpinning ? 'Spinning...' : 'Spin Wheel'}</span>
              </button>
            </div>
          </section>

          {/* Right Column: Names Input, Wheel Settings & Winner History */}
          <aside className="lg:col-span-5 space-y-6">
            {/* Entries Editor */}
            <div
              onDragOver={(e) => {
                if (!isSpinning && e.dataTransfer?.types?.includes('Files')) {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setIsDraggingFile(false);
                }
              }}
              onDrop={async (e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files?.[0];
                if (file) await importFileContent(file);
              }}
              className={`bg-surface rounded-3xl border p-5 sm:p-6 space-y-4 transition-colors ${
                isDraggingFile ? 'border-accent bg-accent/5' : 'border-ink/10'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,.tsv,.json,.md,text/plain,text/csv,application/json"
                onChange={handleFileInputChange}
                className="hidden"
                aria-hidden="true"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-serif text-ink">Participants</h2>
                  <p className="text-xs text-ink/55 mt-0.5 tabular-nums">
                    {entries.length} {entries.length === 1 ? 'name' : 'names'} ·{' '}
                    {cookieSaved ? 'Saved in cookie' : 'Saved locally'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSpinning}
                    title="Upload names (.txt, .csv, .json)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-ink/10 bg-paper text-xs font-semibold text-ink/75 hover:text-accent hover:border-accent/40 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload size={14} />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadFile}
                    disabled={entries.length === 0}
                    title="Download names (.txt)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-ink/10 bg-paper text-xs font-semibold text-ink/75 hover:text-accent hover:border-accent/40 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download size={14} />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShuffle}
                    disabled={isSpinning || entries.length < 2}
                    title="Shuffle names"
                    className="p-2 rounded-lg border border-ink/10 bg-paper text-ink/70 hover:text-accent hover:border-accent/40 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <Shuffle size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleSortAZ}
                    disabled={isSpinning || entries.length < 2}
                    title="Sort A to Z"
                    className="p-2 rounded-lg border border-ink/10 bg-paper text-ink/70 hover:text-accent hover:border-accent/40 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ArrowDownAZ size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    disabled={isSpinning}
                    title="Load sample names"
                    className="p-2 rounded-lg border border-ink/10 bg-paper text-ink/70 hover:text-accent hover:border-accent/40 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSpinning) {
                        const prev = rawText;
                        setRawText('');
                        setImportNotice({ message: 'Cleared all names', previousText: prev });
                      }
                    }}
                    disabled={isSpinning || entries.length === 0}
                    title="Clear all names"
                    className="p-2 rounded-lg border border-ink/10 bg-paper text-ink/70 hover:text-red-500 hover:border-red-500/40 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Quick single-name or paste-list add bar */}
              <form onSubmit={handleQuickAdd} className="flex items-center gap-2">
                <input
                  type="text"
                  value={quickAddName}
                  onChange={(e) => setQuickAddName(e.target.value)}
                  onPaste={handleQuickAddPaste}
                  disabled={isSpinning}
                  placeholder="Add a name or paste a list..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-paper border border-ink/10 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  disabled={isSpinning || !quickAddName.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-ink text-paper text-xs font-semibold hover:bg-ink/85 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Add</span>
                </button>
              </form>

              {importNotice && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs">
                  <span className="text-ink/75 truncate">{importNotice.message}</span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {importNotice.previousText !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setRawText(importNotice.previousText!);
                          setImportNotice(null);
                        }}
                        className="font-semibold text-accent hover:underline cursor-pointer whitespace-nowrap"
                      >
                        Undo
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setImportNotice(null)}
                      aria-label="Dismiss notice"
                      className="text-ink/45 hover:text-ink cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              )}

              {detectedInlineFormat && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-paper border border-ink/10 text-xs">
                  <span className="text-ink/70">Detected {detectedInlineFormat}</span>
                  <button
                    type="button"
                    onClick={handleAutoFormatList}
                    className="font-semibold text-accent hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Auto-format lines
                  </button>
                </div>
              )}

              {/* Bulk multiline editor */}
              <textarea
                rows={8}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                onPaste={handleTextareaPaste}
                disabled={isSpinning}
                aria-label="Participant names, one per line"
                placeholder={"Paste or type names (lines, commas, bullets, numbers, CSV) or drop a .txt/.csv/.json file here..."}
                className="w-full px-4 py-3 rounded-2xl bg-paper border border-ink/10 text-sm leading-relaxed text-ink placeholder:text-ink/35 focus:outline-none focus:border-accent resize-y disabled:opacity-60"
              />
            </div>

            {/* Wheel Options */}
            <div className="bg-surface rounded-3xl border border-ink/10 p-5 sm:p-6 space-y-5">
              <h2 className="text-lg font-serif text-ink">Wheel Settings</h2>

              {/* Auto-remove toggle */}
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-ink">Remove winner after spin</div>
                  <div className="text-xs text-ink/55">
                    Useful for picking multiple winners without repeats
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={removeAfterWin}
                  onChange={(e) => setRemoveAfterWin(e.target.checked)}
                  className="w-5 h-5 accent-accent rounded cursor-pointer shrink-0"
                />
              </label>

              {/* Spin Duration */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-ink/60">Spin Duration</div>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-paper rounded-xl border border-ink/10">
                  {(Object.keys(SPIN_CONFIG) as SpinSpeed[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      disabled={isSpinning}
                      onClick={() => setSpinSpeed(key)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        spinSpeed === key
                          ? 'bg-ink text-paper shadow-sm'
                          : 'text-ink/65 hover:text-ink'
                      }`}
                    >
                      {SPIN_CONFIG[key].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Wheel Themes */}
              <div className="space-y-3">
                <div className="text-xs font-semibold text-ink/60">Wheel Theme</div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-ink/45">Classic</div>
                  <div className="grid grid-cols-2 gap-2">
                    {WHEEL_PALETTES.filter((p) => p.category === 'classic').map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={isSpinning}
                        onClick={() => {
                          setPaletteId(p.id);
                          playTickSound(p.id);
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          paletteId === p.id
                            ? 'border-accent bg-paper text-ink'
                            : 'border-ink/10 bg-paper/50 text-ink/70 hover:border-ink/25'
                        }`}
                      >
                        <span className="text-xs font-semibold truncate">{p.name}</span>
                        <span className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                          {p.colors.slice(0, 4).map((c, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-3.5 rounded-full border border-white/60"
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-ink/45">Seasonal</div>
                  <div className="grid grid-cols-2 gap-2">
                    {WHEEL_PALETTES.filter((p) => p.category === 'seasonal').map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={isSpinning}
                        onClick={() => {
                          setPaletteId(p.id);
                          playTickSound(p.id);
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          paletteId === p.id
                            ? 'border-accent bg-paper text-ink'
                            : 'border-ink/10 bg-paper/50 text-ink/70 hover:border-ink/25'
                        }`}
                      >
                        <span className="text-xs font-semibold truncate">{p.name}</span>
                        <span className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                          {p.colors.slice(0, 4).map((c, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-3.5 rounded-full border border-white/60"
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Winner History */}
            <div className="bg-surface rounded-3xl border border-ink/10 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-serif text-ink">
                  Winner History
                  {history.length > 0 && (
                    <span className="ml-2 text-xs font-sans font-normal text-ink/50 tabular-nums">
                      ({history.length})
                    </span>
                  )}
                </h2>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([]);
                      setWinner(null);
                    }}
                    className="text-xs font-medium text-ink/55 hover:text-accent cursor-pointer"
                  >
                    Clear History
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-ink/50 py-2">
                  No spins yet. Winners from each round will be listed here.
                </p>
              ) : (
                <ul className="divide-y divide-ink/10 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
                  {history.map((item) => (
                    <li
                      key={item.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate">{item.name}</div>
                          <div className="text-[11px] text-ink/50 tabular-nums">
                            Round {item.round} · {item.timestamp}
                            {item.removedFromWheel ? ' · Removed' : ''}
                          </div>
                        </div>
                      </div>
                      {item.removedFromWheel && (
                        <button
                          type="button"
                          onClick={() => handleRestoreWinner(item)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline shrink-0 cursor-pointer"
                        >
                          <Undo2 size={12} />
                          <span>Restore</span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Winner Celebration Modal */}
      {showWinnerModal && winner && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="winner-modal-heading"
          onClick={() => setShowWinnerModal(false)}
          className="fixed inset-0 z-[75] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface border border-ink/15 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative"
          >
            <button
              type="button"
              onClick={() => setShowWinnerModal(false)}
              aria-label="Close winner modal"
              className="absolute top-4 right-4 p-2 rounded-xl text-ink/50 hover:text-ink hover:bg-paper transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="text-center space-y-3 pt-2">
              <div
                className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-white shadow-md"
                style={{ backgroundColor: winner.color }}
              >
                <Trophy size={26} />
              </div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink/50 tabular-nums">
                Round {winner.round} Winner
              </p>
              <h2
                id="winner-modal-heading"
                className="text-3xl sm:text-4xl font-serif font-bold text-ink break-words [text-wrap:balance]"
              >
                {winner.name}
              </h2>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowWinnerModal(false);
                  handleSpin();
                }}
                disabled={entries.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent/90 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Play size={16} />
                <span>Spin Again</span>
              </button>

              {!winner.removedFromWheel && (
                <button
                  type="button"
                  onClick={handleRemoveWinnerFromModal}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-paper border border-ink/10 text-sm font-semibold text-ink hover:border-accent/50 transition-colors cursor-pointer"
                >
                  <UserMinus size={15} />
                  <span>Remove &ldquo;{winner.name}&rdquo; from Wheel</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyWinner}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink/80 hover:text-ink transition-colors cursor-pointer"
                >
                  {copiedWinner ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  <span>{copiedWinner ? 'Copied' : 'Copy Name'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => launchConfetti(winner.color)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-paper border border-ink/10 text-xs font-semibold text-ink/80 hover:text-ink transition-colors cursor-pointer"
                >
                  <Sparkles size={14} className="text-accent" />
                  <span>More Confetti</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
