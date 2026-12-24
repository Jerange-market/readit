export type StoryVoicePreset = {
  id: string;
  label: string;
  description: string;
  rate: number;
  pitch: number;
  volume: number;
  preferredName: RegExp;
};

export type StoryVoiceOption = {
  value: string;
  label: string;
  description: string;
};

export const STORY_VOICE_STORAGE_KEY = "readit-story-voice";
export const STORY_VOICE_PRESET_PREFIX = "preset:";
export const STORY_VOICE_DEVICE_PREFIX = "device:";

export const STORY_VOICE_PRESETS: StoryVoicePreset[] = [
  {
    id: "calm-storyteller",
    label: "Calm Storyteller",
    description: "Warm, even pacing that makes long stories easy to follow.",
    rate: 0.84,
    pitch: 0.94,
    volume: 1,
    preferredName: /natural|aria|jenny|samantha|serena|joanna|salli|zira|sonia|libby|emma|ava|allison|karen|moira|tessa|google uk english female|google us english/i,
  },
  {
    id: "bedtime-relax",
    label: "Bedtime Relax",
    description: "Slow, gentle narration for winding down at night.",
    rate: 0.74,
    pitch: 0.9,
    volume: 0.9,
    preferredName: /samantha|serena|karen|moira|tessa|sonia|libby|emma|ava|jenny|aria|zira|susan|hazel|female|natural/i,
  },
  {
    id: "deep-calm",
    label: "Deep Calm",
    description: "A lower, steady voice for immersive storytelling.",
    rate: 0.82,
    pitch: 0.78,
    volume: 1,
    preferredName: /daniel|david|alex|aaron|fred|george|oliver|ryan|guy|thomas|mark|christopher|eric|brian|male|natural/i,
  },
  {
    id: "soft-soothe",
    label: "Soft & Soothing",
    description: "Light, close narration with a soft, unhurried feel.",
    rate: 0.8,
    pitch: 1.03,
    volume: 0.92,
    preferredName: /aria|jenny|samantha|serena|sonia|libby|emma|ava|female|natural/i,
  },
  {
    id: "natural-storyteller",
    label: "Natural Storyteller",
    description: "Uses the most natural narrator voice available on your device.",
    rate: 0.88,
    pitch: 0.95,
    volume: 1,
    preferredName: /natural|neural|premium|enhanced|siri|google|aria|jenny|guy|daniel|samantha|ava|allison|serena/i,
  },
];

export const DEFAULT_STORY_VOICE_SELECTION = `${STORY_VOICE_PRESET_PREFIX}${STORY_VOICE_PRESETS[0].id}`;

function presetSelection(preset: StoryVoicePreset) {
  return `${STORY_VOICE_PRESET_PREFIX}${preset.id}`;
}

function getPreset(selection: string) {
  if (!selection.startsWith(STORY_VOICE_PRESET_PREFIX)) return null;
  const id = selection.slice(STORY_VOICE_PRESET_PREFIX.length);
  return STORY_VOICE_PRESETS.find((preset) => preset.id === id) ?? null;
}

function deviceVoiceKey(voice: SpeechSynthesisVoice) {
  return voice.voiceURI || `${voice.name}::${voice.lang}`;
}

function normalizedLanguage(language: string) {
  return (language || "en").trim().replace(/_/g, "-").toLowerCase() || "en";
}

function languagePrefix(language: string) {
  return normalizedLanguage(language).split("-")[0] || "en";
}

function voicesForLanguage(voices: SpeechSynthesisVoice[], language: string) {
  if (voices.length === 0) return [];
  const prefix = languagePrefix(language);
  const exactLanguage = voices.filter((voice) => normalizedLanguage(voice.lang) === normalizedLanguage(language));
  if (exactLanguage.length > 0) return exactLanguage;
  const matchingLanguage = voices.filter((voice) => languagePrefix(voice.lang) === prefix);
  if (matchingLanguage.length > 0) return matchingLanguage;
  const english = voices.filter((voice) => languagePrefix(voice.lang) === "en");
  return english.length > 0 ? english : voices;
}

function resolvePresetVoice(
  preset: StoryVoicePreset,
  voices: SpeechSynthesisVoice[],
  language: string,
) {
  const candidates = voicesForLanguage(voices, language);
  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const voice of candidates) {
    let score = 0;
    if (preset.preferredName.test(voice.name)) score += 6;
    if (/natural|neural|premium|enhanced|siri/i.test(voice.name)) score += 2;
    if (voice.default) score += 0.25;
    if (score > bestScore) {
      bestVoice = voice;
      bestScore = score;
    }
  }
  return bestVoice;
}

function resolveDeviceVoice(selection: string, voices: SpeechSynthesisVoice[]) {
  const key = selection.slice(STORY_VOICE_DEVICE_PREFIX.length);
  return voices.find((voice) => deviceVoiceKey(voice) === key) ?? null;
}

export function getStoryVoicePresetOptions(): StoryVoiceOption[] {
  return STORY_VOICE_PRESETS.map((preset) => ({
    value: presetSelection(preset),
    label: preset.label,
    description: preset.description,
  }));
}

export function getStoryDeviceVoiceOptions(voices: SpeechSynthesisVoice[]): StoryVoiceOption[] {
  const seen = new Set<string>();
  const options: StoryVoiceOption[] = [];
  for (const voice of voices) {
    const key = deviceVoiceKey(voice);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    options.push({
      value: `${STORY_VOICE_DEVICE_PREFIX}${key}`,
      label: `${voice.name} (${voice.lang || "unknown"})`,
      description: "Uses this exact voice installed or available on your device.",
    });
  }
  return options;
}

export function loadStoryVoiceSelection() {
  if (typeof window === "undefined") return DEFAULT_STORY_VOICE_SELECTION;
  try {
    const value = window.localStorage.getItem(STORY_VOICE_STORAGE_KEY)?.trim();
    if (value && value.length <= 1000) {
      if (value.startsWith(STORY_VOICE_PRESET_PREFIX) && getPreset(value)) return value;
      if (value.startsWith(STORY_VOICE_DEVICE_PREFIX)) return value;
    }
  } catch {
    // Storage can be unavailable in private browsing or restricted contexts.
  }
  return DEFAULT_STORY_VOICE_SELECTION;
}

export function saveStoryVoiceSelection(selection: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORY_VOICE_STORAGE_KEY, selection.slice(0, 1000));
  } catch {
    // Storage can be unavailable in private browsing or restricted contexts.
  }
}

export function getStoryVoiceLabel(selection: string, voices: SpeechSynthesisVoice[]) {
  const preset = getPreset(selection);
  if (preset) return preset.label;
  if (selection.startsWith(STORY_VOICE_DEVICE_PREFIX)) {
    const voice = resolveDeviceVoice(selection, voices);
    return voice?.name || "Device voice";
  }
  return STORY_VOICE_PRESETS[0].label;
}

export function getStoryVoiceDescription(selection: string, voices: SpeechSynthesisVoice[]) {
  const preset = getPreset(selection);
  if (preset) return preset.description;
  if (selection.startsWith(STORY_VOICE_DEVICE_PREFIX)) {
    const voice = resolveDeviceVoice(selection, voices);
    if (voice) return `Uses ${voice.name} (${voice.lang}) with calm story pacing.`;
  }
  return STORY_VOICE_PRESETS[0].description;
}

export function createStoryUtterance(
  text: string,
  selection: string,
  voices: SpeechSynthesisVoice[],
  language = "en",
) {
  const utterance = new SpeechSynthesisUtterance(text);
  const requestedPreset = getPreset(selection);
  let preset = requestedPreset;
  let voice: SpeechSynthesisVoice | null = null;

  if (selection.startsWith(STORY_VOICE_DEVICE_PREFIX)) {
    voice = resolveDeviceVoice(selection, voices);
    if (!voice) {
      preset = STORY_VOICE_PRESETS[0];
      voice = resolvePresetVoice(preset, voices, language);
    }
  } else {
    preset = requestedPreset ?? STORY_VOICE_PRESETS[0];
    voice = resolvePresetVoice(preset, voices, language);
  }

  if (voice) utterance.voice = voice;
  if (preset) {
    utterance.rate = preset.rate;
    utterance.pitch = preset.pitch;
    utterance.volume = preset.volume;
  } else {
    utterance.rate = 0.86;
    utterance.pitch = 0.95;
    utterance.volume = 1;
  }
  utterance.lang = voice?.lang || normalizedLanguage(language);
  return utterance;
}
