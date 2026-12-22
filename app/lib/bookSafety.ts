const FORBIDDEN_CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;
const FORBIDDEN_BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069]/u;
const INVISIBLE_CHARACTERS = /[\u200B-\u200D\uFEFF]/gu;

export function bookTextSafetyError(text: string) {
  const normalized = text ?? "";
  if (FORBIDDEN_CONTROL_CHARACTERS.test(normalized)) {
    return "This book contains unsupported control characters.";
  }
  if (FORBIDDEN_BIDI_CONTROLS.test(normalized)) {
    return "This book contains text-direction characters that are not allowed.";
  }
  const invisibleCount = (normalized.match(INVISIBLE_CHARACTERS) ?? []).length;
  if (invisibleCount > 0 && invisibleCount * 100 > Math.max(normalized.length, 1)) {
    return "This book contains too many invisible characters.";
  }
  return null;
}
