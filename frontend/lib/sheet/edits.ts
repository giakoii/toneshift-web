import type { SheetEvent, SheetMeasure, SheetPitch, SheetTimeSignature } from "@/lib/sheet/types";

export type DurationEditMode = "ripple" | "keep";

export interface SheetEventEdit {
  pitches?: SheetPitch[];
  duration?: number;
  rest?: boolean;
  mode?: DurationEditMode;
}

export interface SheetMeasureStructureEdit {
  timeSignature?: SheetTimeSignature;
  isUnmetered?: boolean;
  repeatStart?: boolean;
  repeatEnd?: number;
  ending?: number[];
}

const EPSILON = 1e-9;
const MAX_BEATS = 4096;

function eventEnd(event: SheetEvent) {
  return event.onset + event.duration;
}

function measureLength(measure: SheetMeasure) {
  return measure.events.reduce((end, event) => Math.max(end, eventEnd(event)), measure.playbackBeats ?? 0);
}

function barAt(starts: number[], onset: number) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= onset + EPSILON) low = middle;
    else high = middle - 1;
  }
  return low;
}

function segmentedPitches(pitches: SheetPitch[], startsBefore: boolean, endsAfter: boolean): SheetPitch[] {
  return pitches.map((pitch) => {
    const { tie, ...written } = pitch;
    const hasStart = startsBefore || tie === "stop" || tie === "continue";
    const hasEnd = endsAfter || tie === "start" || tie === "continue";
    const nextTie = hasStart ? (hasEnd ? "continue" : "stop") : (hasEnd ? "start" : undefined);
    return nextTie ? { ...written, tie: nextTie } : written;
  });
}

function additionalId(eventId: string, ids: Set<string>) {
  let candidate = eventId + ":next";
  while (ids.has(candidate)) candidate += ":next";
  ids.add(candidate);
  return candidate;
}

/** Work in absolute quarter-note positions so local onset changes never shift another lane. */
export function applySheetEventEdit(
  measures: readonly SheetMeasure[],
  eventId: string,
  edit: SheetEventEdit,
  mode: DurationEditMode = edit.mode ?? "ripple",
): SheetMeasure[] {
  if (edit.duration !== undefined && (!Number.isFinite(edit.duration) || edit.duration < 0 || edit.duration > MAX_BEATS)) {
    throw new RangeError("Trường độ nằm ngoài phạm vi hỗ trợ.");
  }
  const firstBar = measures.findIndex(({ events }) => events.some(({ id }) => id === eventId));
  const selected = measures[firstBar]?.events.find(({ id }) => id === eventId);
  if (!selected) throw new Error("Không tìm thấy nốt cần sửa.");
  const duration = edit.duration ?? selected.duration;
  if (duration === 0 && (selected.duration !== 0 || edit.rest)) {
    throw new RangeError("Chỉ nốt hoa mỹ mới có trường độ bằng 0.");
  }
  if (selected.duration === 0 && duration > 0) throw new RangeError("Nốt hoa mỹ giữ nguyên vị trí ngắn trước nốt chính.");
  const updated = { ...selected, duration, pitches: edit.rest ? [] : edit.pitches ?? selected.pitches };
  const delta = duration - selected.duration;
  if (Math.abs(delta) <= EPSILON) return measures.map((measure, index) => index === firstBar
    ? { ...measure, events: measure.events.map((event) => event.id === eventId ? updated : event) } : measure);

  const starts: number[] = [];
  let total = 0;
  for (const measure of measures) {
    starts.push(total);
    total += measureLength(measure);
  }
  const at = starts[firstBar] + selected.onset;
  const oldEnd = at + selected.duration;
  const lane = (event: SheetEvent) => event.staff === selected.staff && event.voice === selected.voice;
  const followingBoundary = measures.findIndex((measure, index) => index > firstBar && (
    measure.repeatStart || measures[index - 1].repeatEnd !== undefined ||
    (measure.ending?.join(",") ?? "") !== (measures[index - 1].ending?.join(",") ?? "")
  ));
  const boundary = followingBoundary < 0 ? (measures.at(-1)?.repeatEnd !== undefined ? total : Infinity) : starts[followingBoundary];
  const ids = new Set(measures.flatMap(({ events }) => events.map(({ id }) => id)));
  const result = measures.map((measure) => ({ ...measure, playbackBeats: measureLength(measure), events: [] as SheetEvent[] }));

  function place(event: SheetEvent, onset: number) {
    const end = onset + event.duration;
    if (end > boundary + EPSILON) throw new Error("Đoạn sửa vượt qua mốc lặp hoặc kết theo lượt. Hãy chỉnh mốc này trước.");
    let bar = barAt(starts, onset);
    if (event.duration === 0) {
      result[bar].events.push({ ...event, onset: Math.max(0, onset - starts[bar]) });
      return;
    }
    let position = onset;
    while (position < end - EPSILON) {
      const stop = Math.min(end, starts[bar + 1] ?? Infinity);
      const continued = position > onset + EPSILON;
      if (stop > position + EPSILON) {
        const fragment = {
          ...event,
          id: continued ? additionalId(event.id, ids) : event.id,
          onset: Math.max(0, position - starts[bar]),
          duration: stop - position,
          pitches: segmentedPitches(event.pitches, continued, stop < end - EPSILON),
        };
        result[bar].events.push(fragment);
        result[bar].playbackBeats = Math.max(result[bar].playbackBeats, eventEnd(fragment));
      }
      position = stop;
      bar++;
    }
  }

  for (const [index, measure] of measures.entries()) {
    for (const event of measure.events) {
      const onset = starts[index] + event.onset;
      if (event.id === eventId) {
        place(updated, at);
      } else if (index >= firstBar && onset < boundary && lane(event) && onset > at + EPSILON) {
        if (mode === "keep" && duration > selected.duration && onset >= oldEnd - EPSILON && onset < at + duration - EPSILON) {
          throw new Error("Trường độ mới chồng lên nốt kế tiếp trong cùng bè.");
        }
        if (mode === "ripple" && onset >= oldEnd - EPSILON) place(event, onset + delta);
        else result[index].events.push(event);
      } else result[index].events.push(event);
    }
  }
  for (const measure of result) measure.events.sort((left, right) => left.onset - right.onset);
  return result;
}

export function updateSheetMeasureStructure(
  measures: readonly SheetMeasure[], measureIndex: number, edit: SheetMeasureStructureEdit,
): SheetMeasure[] {
  const source = measures[measureIndex];
  if (!source) throw new RangeError("Không tìm thấy ô nhịp cần sửa.");
  if (edit.timeSignature && (!Number.isInteger(edit.timeSignature.beats) || edit.timeSignature.beats < 1 ||
    edit.timeSignature.beats > 128 || !Number.isInteger(edit.timeSignature.beatType) ||
    edit.timeSignature.beatType < 1 || edit.timeSignature.beatType > 128)) {
    throw new RangeError("Chỉ số nhịp không hợp lệ.");
  }
  if (edit.repeatEnd !== undefined && (!Number.isInteger(edit.repeatEnd) || edit.repeatEnd < 1 || edit.repeatEnd > 32) ||
    edit.ending?.some((pass) => !Number.isInteger(pass) || pass < 1 || pass > 32)) {
    throw new RangeError("Lượt lặp phải nằm trong khoảng 1 đến 32.");
  }
  const updated = { ...source, ...edit };
  if ("ending" in edit) updated.ending = edit.ending?.length ? [...new Set(edit.ending)] : undefined;
  if ("repeatStart" in edit || "repeatEnd" in edit || "ending" in edit) delete updated.structureWarning;
  if (edit.timeSignature && !source.events.length && !measureLength(source)) {
    updated.playbackBeats = edit.timeSignature.beats * 4 / edit.timeSignature.beatType;
  }
  return measures.map((measure, index) => index === measureIndex ? updated : measure);
}


export function applySheetMeterHint(measures: readonly SheetMeasure[], meter: SheetTimeSignature): SheetMeasure[] {
  return measures.map((measure) => {
    if (measure.timeSignature || measure.isUnmetered) return measure;
    const beats = measureLength(measure);
    return {
      ...measure,
      timeSignature: meter,
      ...(beats === 0 && measure.events.length === 0 ? { playbackBeats: meter.beats * 4 / meter.beatType } : {}),
    };
  });
}

/** Split a merged measure immediately before the chosen event; a sounding note carries through as a tie. */
export function splitSheetMeasure(measures: readonly SheetMeasure[], measureIndex: number, eventId: string): SheetMeasure[] {
  const source = measures[measureIndex];
  if (!source) throw new RangeError("Không tìm thấy ô nhịp cần tách.");
  const pivot = source.events.find((event) => event.id === eventId)?.onset;
  const length = measureLength(source);
  if (pivot === undefined || pivot <= EPSILON || pivot >= length - EPSILON) {
    throw new Error("Chọn một nốt nằm bên trong ô nhịp để tách.");
  }
  const ids = new Set(measures.flatMap(({ events }) => events.map(({ id }) => id)));
  const left: SheetMeasure = { ...source, events: [], playbackBeats: pivot, repeatEnd: undefined };
  const right: SheetMeasure = {
    ...source, number: source.number + "b", events: [], playbackBeats: length - pivot,
    key: undefined, repeatStart: undefined, isPickup: undefined,
  };
  for (const event of source.events) {
    if (event.onset >= pivot - EPSILON) right.events.push({ ...event, onset: Math.max(0, event.onset - pivot) });
    else if (eventEnd(event) <= pivot + EPSILON) left.events.push(event);
    else {
      left.events.push({ ...event, duration: pivot - event.onset, pitches: segmentedPitches(event.pitches, false, true) });
      right.events.push({
        ...event, id: additionalId(event.id, ids), onset: 0, duration: eventEnd(event) - pivot,
        pitches: segmentedPitches(event.pitches, true, false),
      });
    }
  }
  left.events.sort((a, b) => a.onset - b.onset);
  right.events.sort((a, b) => a.onset - b.onset);
  return [...measures.slice(0, measureIndex), left, right, ...measures.slice(measureIndex + 1)];
}
