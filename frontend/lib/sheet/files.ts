import type { SheetMeterScope, SheetTimeSignature } from "./types";

export const MAX_SCAN_BYTES = 4 * 1024 * 1024;
export const MAX_SHEET_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_SHEET_TITLE_LENGTH = 120;
export const SCAN_METER_HEADER = "X-Sheet-Meter";
export const SCAN_METER_SCOPE_HEADER = "X-Sheet-Meter-Scope";
export const SCAN_TITLE_HEADER = "X-Sheet-Title";

export type ScanContentType = "application/pdf" | "image/png" | "image/jpeg";

const SCAN_SIGNATURES: Record<ScanContentType, readonly number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff],
};

export function scanContentType(fileName: string): ScanContentType | null {
  const extension = fileName.toLowerCase().split(".").pop();
  if (extension === "pdf") return "application/pdf";
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  return null;
}

export function sheetImageType(fileName: string) {
  const type = scanContentType(fileName);
  return type === "image/png" || type === "image/jpeg" ? type : null;
}

export function matchesScanContent(buffer: ArrayBuffer, type: ScanContentType): boolean {
  const bytes = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 8));
  return SCAN_SIGNATURES[type].every((byte, offset) => bytes[offset] === byte);
}

export function readScanMeterScope(header: string | null): SheetMeterScope | undefined {
  return header === "image" || header === "page1" || header === "score" ? header : undefined;
}

export function readScanMeter(header: string | null): SheetTimeSignature | undefined {
  const match = /^(\d{1,2})\/(1|2|4|8|16|32)$/.exec(header ?? "");
  const beats = Number(match?.[1]);
  return match && beats >= 1 && beats <= 24 ? { beats, beatType: Number(match[2]) } : undefined;
}

export function readScanTitle(header: string | null): string {
  if (!header || header.length > MAX_SHEET_TITLE_LENGTH * 9) return "";
  try {
    const title = decodeURIComponent(header).trim().normalize("NFC");
    return title.length <= MAX_SHEET_TITLE_LENGTH && !/[\p{Cc}\p{Cf}]/u.test(title) ? title : "";
  } catch {
    return "";
  }
}
