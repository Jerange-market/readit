export type ReaderTheme = "night" | "warm";

export type ReaderPreferences = {
  theme: ReaderTheme;
  fontSize: number;
  serif: boolean;
};

export type AppPreferences = {
  reduceMotion: boolean;
};

export const READER_PREFERENCES_STORAGE_KEY = "readit-reader-preferences";
export const APP_PREFERENCES_STORAGE_KEY = "readit-app-preferences";
export const APP_PREFERENCES_UPDATED_EVENT = "readit-app-preferences-updated";

export const READER_FONT_SIZE_CLASSES = ["text-base", "text-lg", "text-xl", "text-2xl"] as const;
export const READER_FONT_SIZE_LABELS = ["Small", "Medium", "Large", "Extra large"] as const;

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  theme: "night",
  fontSize: 1,
  serif: true,
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  reduceMotion: false,
};

function readStoredJson(key: string): unknown {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function normalizeFontSize(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_READER_PREFERENCES.fontSize;
  }
  return Math.min(READER_FONT_SIZE_CLASSES.length - 1, Math.max(0, Math.round(value)));
}

export function loadReaderPreferences(): ReaderPreferences {
  const stored = readStoredJson(READER_PREFERENCES_STORAGE_KEY);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_READER_PREFERENCES };
  const record = stored as Record<string, unknown>;
  return {
    theme: record.theme === "warm" ? "warm" : "night",
    fontSize: normalizeFontSize(record.fontSize),
    serif: typeof record.serif === "boolean" ? record.serif : DEFAULT_READER_PREFERENCES.serif,
  };
}

export function saveReaderPreferences(preferences: ReaderPreferences) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(READER_PREFERENCES_STORAGE_KEY, JSON.stringify({
      theme: preferences.theme === "warm" ? "warm" : "night",
      fontSize: normalizeFontSize(preferences.fontSize),
      serif: Boolean(preferences.serif),
    }));
  } catch {
    // Storage can be unavailable in private browsing or restricted contexts.
  }
}

export function loadAppPreferences(): AppPreferences {
  const stored = readStoredJson(APP_PREFERENCES_STORAGE_KEY);
  if (!stored || typeof stored !== "object") return { ...DEFAULT_APP_PREFERENCES };
  const record = stored as Record<string, unknown>;
  return {
    reduceMotion: typeof record.reduceMotion === "boolean"
      ? record.reduceMotion
      : DEFAULT_APP_PREFERENCES.reduceMotion,
  };
}

export function saveAppPreferences(preferences: AppPreferences) {
  if (typeof window === "undefined") return;
  const normalized: AppPreferences = { reduceMotion: Boolean(preferences.reduceMotion) };
  try {
    window.localStorage.setItem(APP_PREFERENCES_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Storage can be unavailable in private browsing or restricted contexts.
  }
  window.dispatchEvent(new CustomEvent<AppPreferences>(APP_PREFERENCES_UPDATED_EVENT, {
    detail: normalized,
  }));
}
