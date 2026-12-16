export interface ProgressRecord {
  completed: boolean;
  bestMoves: number | null;
  bestPushes: number | null;
  bestTimeMs: number | null;
  stars: number;
  plays: number;
  lastPlayedAt: number | null;
}

export type ProgressMap = Record<string, ProgressRecord>;

export interface Settings {
  sfxEnabled: boolean;
  volume: number;
}

export const PROGRESS_KEY = 'topo-sokoban:progress:v1';
export const SETTINGS_KEY = 'topo-sokoban:settings:v1';
export const HINTS_KEY = 'topo-sokoban:seen-hints:v1';

export const DEFAULT_SETTINGS: Settings = {
  sfxEnabled: true,
  volume: 0.6,
};

export function emptyProgressRecord(): ProgressRecord {
  return {
    completed: false,
    bestMoves: null,
    bestPushes: null,
    bestTimeMs: null,
    stars: 0,
    plays: 0,
    lastPlayedAt: null,
  };
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function readJSON<T>(key: string, fallback: T): T {
  const s = storage();
  if (!s) return fallback;
  try {
    const raw = s.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify(value));
  } catch {
    // 本地存储不可用（隐私模式/配额已满）时静默降级，不影响游戏。
  }
}

function sanitizeRecord(raw: unknown): ProgressRecord {
  const base = emptyProgressRecord();
  if (typeof raw !== 'object' || raw === null) return base;
  const r = raw as Record<string, unknown>;
  const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const intOrNull = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  return {
    completed: r.completed === true,
    bestMoves: intOrNull(r.bestMoves),
    bestPushes: intOrNull(r.bestPushes),
    bestTimeMs: numOrNull(r.bestTimeMs),
    stars: typeof r.stars === 'number' && Number.isInteger(r.stars) ? Math.max(0, Math.min(3, r.stars)) : 0,
    plays: typeof r.plays === 'number' && Number.isInteger(r.plays) && r.plays >= 0 ? r.plays : 0,
    lastPlayedAt: numOrNull(r.lastPlayedAt),
  };
}

export function loadProgress(): ProgressMap {
  const raw = readJSON<Record<string, unknown>>(PROGRESS_KEY, {});
  const result: ProgressMap = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return result;
  for (const [id, value] of Object.entries(raw)) {
    result[id] = sanitizeRecord(value);
  }
  return result;
}

export function saveProgress(progress: ProgressMap): void {
  writeJSON(PROGRESS_KEY, progress);
}

export function loadSettings(): Settings {
  const raw = readJSON<Partial<Settings>>(SETTINGS_KEY, {});
  const volume = typeof raw.volume === 'number' && Number.isFinite(raw.volume) ? Math.min(1, Math.max(0, raw.volume)) : 0.6;
  return {
    sfxEnabled: raw.sfxEnabled !== false,
    volume,
  };
}

export function saveSettings(settings: Settings): void {
  writeJSON(SETTINGS_KEY, settings);
}

export function loadSeenHints(): string[] {
  const raw = readJSON<unknown>(HINTS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === 'string');
}

export function saveSeenHints(hints: string[]): void {
  writeJSON(HINTS_KEY, [...new Set(hints)]);
}

export interface CompletionResult {
  moves: number;
  pushes: number;
  timeMs: number;
  stars: number;
}

/** 记录一次通关，只保留更好的成绩；返回新的进度对象。 */
export function recordCompletion(
  progress: ProgressMap,
  levelId: string,
  result: CompletionResult,
  now = Date.now(),
): ProgressMap {
  const prev = progress[levelId] ?? emptyProgressRecord();
  const lower = (a: number | null, b: number) => (a === null ? b : Math.min(a, b));
  const next: ProgressRecord = {
    completed: true,
    bestMoves: lower(prev.bestMoves, result.moves),
    bestPushes: lower(prev.bestPushes, result.pushes),
    bestTimeMs: prev.bestTimeMs === null ? result.timeMs : Math.min(prev.bestTimeMs, result.timeMs),
    stars: Math.max(prev.stars, result.stars),
    plays: prev.plays + 1,
    lastPlayedAt: now,
  };
  return { ...progress, [levelId]: next };
}
