import { toUnicodeAccidentals, vietnameseNoteName, type KeyMode } from "@/lib/key-spelling";
import { formatSheetEvents, type SheetNotation, type SheetTransposition } from "@/lib/sheet/transpose";
import type { SheetEvent, SheetPart } from "@/lib/sheet/types";

export type OutputMode = "original" | "transpose";

export const majorKeys = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B", "Cb"];
export const minorKeys = ["C", "C#", "D", "D#", "Eb", "E", "F", "F#", "G", "G#", "Ab", "A", "A#", "Bb", "B"];
export const allKeys = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B", "Cb"];

export function specificKeyLabel(tonic: string, mode: KeyMode | null) {
  const modeLabel = mode === "major" ? " trưởng" : mode === "minor" ? " thứ" : "";
  return `${toUnicodeAccidentals(tonic)} (${vietnameseNoteName(tonic)}${modeLabel})`;
}

export function keyOptions(mode: KeyMode | null, selection: string) {
  const keys = mode === "major" ? majorKeys : mode === "minor" ? minorKeys : allKeys;
  const values = selection && !keys.includes(selection) ? [...keys, selection] : keys;
  return values.map((value) => ({ value, label: specificKeyLabel(value, mode) }));
}

export function createOutput(part: SheetPart, notation: SheetNotation, transposition?: SheetTransposition) {
  const lanes = new Map<string, { label: string; bars: Map<number, SheetEvent[]> }>();
  for (const [index, measure] of part.measures.entries()) {
    for (const event of measure.events) {
      const key = JSON.stringify([event.staff, event.voice]);
      let lane = lanes.get(key);
      if (!lane) {
        lane = { label: `Khuông ${event.staff} · Bè ${event.voice}`, bars: new Map() };
        lanes.set(key, lane);
      }
      const events = lane.bars.get(index);
      if (events) events.push(event);
      else lane.bars.set(index, [event]);
    }
  }

  if (lanes.size === 1) {
    const measures = part.measures.map(({ events }) => formatSheetEvents(events, notation, transposition));
    const lines: string[] = [];
    for (let start = 0; start < measures.length; start += 4) {
      lines.push(`| ${measures.slice(start, start + 4).join(" | ")} |`);
    }
    return lines.join("\n");
  }

  return [...lanes.values()].map(({ label, bars }) => {
    const lines = [label];
    let start = 0;
    let last = -1;
    let run: string[] = [];
    function appendRun() {
      if (!run.length) return;
      lines.push(`Ô ${part.measures[start].number} | ${run.join(" | ")} |`);
      run = [];
    }

    for (const [index, events] of bars) {
      if (index !== last + 1 || run.length === 4) appendRun();
      if (!run.length) start = index;
      run.push(formatSheetEvents(events, notation, transposition));
      last = index;
    }
    appendRun();
    return lines.join("\n");
  }).join("\n\n");
}

export function makeDownloadName(stem: string, outputMode: OutputMode) {
  const suffix = outputMode === "original" ? "not-goc" : "doi-tone";
  return `${stem}-${suffix}.txt`;
}

export function sanitizeFileStem(stem: string) {
  const cleaned = stem.replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, "").trim().replace(/^[. ]+|[. ]+$/g, "");
  if (!cleaned) return "";
  const safe = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:[. ]|$)/i.test(cleaned) ? "_" + cleaned : cleaned;
  const bytes = new Uint8Array(240);
  const { written } = new TextEncoder().encodeInto(safe, bytes);
  return new TextDecoder().decode(bytes.subarray(0, written)).trimEnd();
}
