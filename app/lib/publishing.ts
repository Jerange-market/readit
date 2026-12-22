export const UPLOAD_AGREEMENT_VERSION = "readit-upload-v2";
export const TERMS_VERSION = "readit-terms-2026-12-12-v2";
export const PRIVACY_VERSION = "readit-privacy-2026-12-12-v2";

export const UPLOAD_STATUSES = [
  "draft",
  "scanning",
  "ready",
  "published",
  "quarantined",
  "pending",
  "rejected",
  "blocked",
  "approved",
] as const;

export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

export const SCAN_STATUSES = [
  "pending",
  "scanning",
  "clean",
  "failed",
  "quarantined",
  "malicious",
  "skipped",
] as const;

export type ScanStatus = (typeof SCAN_STATUSES)[number];

export const PUBLISHING_GENRES = [
  { value: "novels", label: "Novels & stories" },
  { value: "education", label: "Education" },
  { value: "entertainment", label: "Entertainment" },
] as const;

export type PublishingGenre = (typeof PUBLISHING_GENRES)[number]["value"];

export function isPublishedUploadStatus(status: string | null | undefined) {
  return status === "published" || status === "approved";
}

export function uploadStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "draft":
      return "Draft";
    case "scanning":
      return "Scanning";
    case "ready":
      return "Ready for final review";
    case "published":
    case "approved":
      return "Published";
    case "quarantined":
      return "Quarantined";
    case "pending":
      return "Pending review";
    case "rejected":
      return "Rejected";
    case "blocked":
      return "Blocked";
    default:
      return status || "Unknown";
  }
}

export function scanStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "pending":
      return "Scan pending";
    case "scanning":
      return "Scanning";
    case "clean":
      return "Scan clean";
    case "failed":
      return "Scan failed";
    case "quarantined":
      return "Quarantined";
    case "malicious":
      return "Malware detected";
    case "skipped":
      return "Scan skipped";
    default:
      return status || "Unknown";
  }
}

export function expectedMimeType(fileFormat: string | null | undefined) {
  switch (fileFormat) {
    case "txt":
      return "text/plain";
    case "pdf":
      return "application/pdf";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    default:
      return null;
  }
}

export function isPublishingGenre(value: string): value is PublishingGenre {
  return PUBLISHING_GENRES.some((genre) => genre.value === value);
}
