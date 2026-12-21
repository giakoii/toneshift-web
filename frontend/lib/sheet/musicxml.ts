import { DOMParser, type Element } from "@xmldom/xmldom";
import { Unzip, UnzipInflate } from "fflate";
import { MAX_SHEET_FILE_BYTES } from "@/lib/sheet/files";
import type {
  SheetEvent,
  SheetKey,
  SheetMeasure,
  SheetPart,
  SheetPitch,
  SheetScore,
  SheetStep,
  SheetTimeSignature,
} from "@/lib/sheet/types";

const MAX_XML_BYTES = MAX_SHEET_FILE_BYTES;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_ARCHIVE_ENTRIES = 1024;
const MAX_NOTES = 40_000;
const MAX_MEASURES = 12_000;
const MAX_PARTS = 128;
const MAX_TITLE_LENGTH = 512;
const MAX_PART_NAME_LENGTH = 256;
const MAX_PART_ID_LENGTH = 128;
const MAX_NUMBER_LENGTH = 64;
const MAX_ROOTFILE_PATH_LENGTH = 1024;
const ARCHIVE_CHUNK_BYTES = 4096;
const MANIFEST_PATH = "META-INF/container.xml";
const MUSICXML_MEDIA_TYPE = "application/vnd.recordare.musicxml+xml";
const TIMING_EPSILON = 1e-9;
const MAX_MEASURE_QUARTERS = 4096;

const externalDoctype = /^<!DOCTYPE\s+(?:score-partwise|score-timewise|container)\s+(?:(?:PUBLIC\s+(?:"[^"<>]*"|'[^'<>]*')\s+)|SYSTEM\s+)(?:"[^"<>]*"|'[^'<>]*')\s*>/;

interface ScoreBudget {
  notes: number;
  measures: number;
}

interface PartState {
  divisions?: number;
  timeSignature?: SheetTimeSignature | null;
  pendingRepeatStart?: boolean;
  ending?: number[];
  part: SheetPart;
}

interface NoteAnchor {
  onset: number;
  duration: number;
  isRest: boolean;
  groups: SheetEvent[];
}

function children(element: Element): Element[] {
  const result: Element[] = [];
  for (let node = element.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1) result.push(node as Element);
  }
  return result;
}

function child(element: Element, localName: string): Element | undefined {
  return children(element).find((node) => node.localName === localName);
}

function childText(element: Element, localName: string): string {
  return child(element, localName)?.textContent?.trim() ?? "";
}

function boundedText(value: string, label: string, limit: number): string {
  if (value.length > limit) throw new Error(`${label} vượt quá ${limit} ký tự.`);
  return value;
}

function partId(node: Element): string {
  return boundedText(node.getAttribute("id")?.trim() ?? "", "Mã phần nhạc", MAX_PART_ID_LENGTH);
}

function stripExternalDoctype(xml: string, description: string): string {
  const markers = /<!--|<!\[CDATA\[|<\?|<!DOCTYPE\b|<!ENTITY\b/g;
  let doctype: { start: number; end: number } | undefined;
  let prologueEnd = 0;
  let inPrologue = true;
  let markup: RegExpExecArray | null;

  // Skip complete comments, CDATA sections, and instructions in one pass.
  // Checking their closers directly keeps malformed input linear to scan.
  while ((markup = markers.exec(xml))) {
    const marker = markup[0];
    const offset = markup.index;
    if (inPrologue && (marker === "<![CDATA[" || xml.slice(prologueEnd, offset).trim())) inPrologue = false;
    if (marker === "<!DOCTYPE" || marker === "<!ENTITY") {
      const match = marker === "<!DOCTYPE" && externalDoctype.exec(xml.slice(offset));
      if (match) {
        if (doctype || !inPrologue) throw new Error(`${description} có khai báo DOCTYPE sai vị trí.`);
        doctype = { start: offset, end: offset + match[0].length };
        markers.lastIndex = doctype.end;
        prologueEnd = markers.lastIndex;
        continue;
      }
      throw new Error(`${description} chứa khai báo DOCTYPE hoặc thực thể XML không được hỗ trợ.`);
    }

    const closer = marker === "<!--" ? "-->" : marker === "<?" ? "?>" : "]]>";
    const end = xml.indexOf(closer, markers.lastIndex);
    if (end < 0) throw new Error(`${description} có cấu trúc XML không hợp lệ.`);
    markers.lastIndex = end + closer.length;
    if (inPrologue) prologueEnd = markers.lastIndex;
  }

  return doctype ? xml.slice(0, doctype.start) + xml.slice(doctype.end) : xml;
}

function parseXmlRoot(xml: string, description: string): Element {
  const safeXml = stripExternalDoctype(xml, description);
  try {
    const root = new DOMParser({
      onError: (_level, message) => { throw new Error(message); },
    }).parseFromString(safeXml, "application/xml").documentElement;
    if (root) return root;
  } catch {
    throw new Error(`${description} có cấu trúc XML không hợp lệ.`);
  }
  throw new Error(`${description} trống.`);
}

function decimal(value: string, label: string): number {
  const number = Number(value);
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(number)) {
    throw new Error(`${label} không hợp lệ.`);
  }
  return number;
}

function parseKey(element: Element): SheetKey {
  const fifthsText = childText(element, "fifths");
  if (!fifthsText) throw new Error("Chưa hỗ trợ hóa biểu phi truyền thống.");
  const fifths = decimal(fifthsText, "Hóa biểu");
  if (!Number.isInteger(fifths) || Math.abs(fifths) > 7) {
    throw new Error("Hóa biểu chỉ có thể chứa tối đa bảy dấu thăng hoặc dấu giáng.");
  }
  const mode = childText(element, "mode");
  return { fifths, mode: mode === "major" || mode === "minor" ? mode : null };
}

function parseTie(note: Element): SheetPitch["tie"] {
  const noteChildren = children(note);
  const soundTies = noteChildren.filter((element) => element.localName === "tie");
  const ties = soundTies.length ? soundTies : noteChildren
    .filter((element) => element.localName === "notations")
    .flatMap(children)
    .filter((element) => element.localName === "tied");
  if (!ties.length) return undefined;
  const types = new Set(ties.map((element) => element.getAttribute("type")));
  if (types.has("continue") || (types.has("start") && types.has("stop"))) return "continue";
  if (types.has("start")) return "start";
  if (types.has("stop")) return "stop";
  return undefined;
}

function parsePitch(element: Element, note: Element): SheetPitch {
  const step = childText(element, "step");
  if (!/^[A-G]$/.test(step)) throw new Error("Tên nốt ghi trên bản nhạc không hợp lệ.");
  const octave = decimal(childText(element, "octave"), "Quãng tám của nốt");
  if (!Number.isInteger(octave) || octave < 0 || octave > 9) {
    throw new Error("Quãng tám của nốt phải là số nguyên từ 0 đến 9.");
  }
  const alterElement = child(element, "alter");
  const alter = alterElement ? decimal(alterElement.textContent?.trim() ?? "", "Dấu hóa của nốt") : 0;
  if (!Number.isInteger(alter)) throw new Error("Chưa hỗ trợ nốt có dấu hóa vi cung.");
  if (Math.abs(alter) > 3) throw new Error("Chỉ hỗ trợ dấu hóa làm thay đổi cao độ tối đa ba nửa cung.");
  const pitch: SheetPitch = { step: step as SheetStep, alter, octave };
  const tie = parseTie(note);
  if (tie) pitch.tie = tie;
  return pitch;
}

function readMeter(time: Element): SheetTimeSignature | null {
  let totalBeats = 0;
  let commonBeatType = 1;
  let beats = 0;
  for (const node of children(time)) {
    if (node.localName === "senza-misura") return null;
    const value = node.textContent?.trim() ?? "";
    if (node.localName === "beats") {
      if (beats || !/^\d+(?:\s*\+\s*\d+)*$/.test(value)) return null;
      beats = value.split("+").reduce((sum, group) => sum + Number(group), 0);
      if (!Number.isSafeInteger(beats) || beats <= 0) return null;
    } else if (node.localName === "beat-type") {
      const beatType = Number(value);
      if (!beats || !/^\d+$/.test(value) || !Number.isSafeInteger(beatType) || beatType <= 0) return null;
      let left = commonBeatType;
      let right = beatType;
      while (right) [left, right] = [right, left % right];
      const denominator = commonBeatType / left * beatType;
      totalBeats = totalBeats * (denominator / commonBeatType) + beats * (denominator / beatType);
      if (!Number.isSafeInteger(denominator) || !Number.isSafeInteger(totalBeats)) return null;
      commonBeatType = denominator;
      beats = 0;
    }
  }
  return !beats && totalBeats > 0 && (totalBeats * 4) / commonBeatType <= MAX_MEASURE_QUARTERS
    ? { beats: totalBeats, beatType: commonBeatType } : null;
}

function readEndingPasses(value: string): number[] {
  const trimmed = value.trim();
  if (trimmed.length > MAX_NUMBER_LENGTH || !/^\d+(?:\s*,\s*\d+)*$/.test(trimmed)) return [];
  const passes = trimmed.split(",").map(Number);
  return passes.every((pass) => Number.isSafeInteger(pass) && pass >= 1 && pass <= 32)
    ? [...new Set(passes)] : [];
}

function readBarline(node: Element, measure: SheetMeasure, previous: SheetMeasure | undefined, state: PartState) {
  const location = node.getAttribute("location") || "right";
  const repeat = child(node, "repeat");
  const ending = child(node, "ending");
  if (location !== "left" && location !== "right") {
    if (repeat || ending) measure.structureWarning = true;
    return;
  }

  const onLeft = location === "left";
  if (repeat) {
    const direction = repeat.getAttribute("direction");
    if (direction === "forward") {
      if (onLeft) measure.repeatStart = true;
      else state.pendingRepeatStart = true;
    } else if (direction === "backward") {
      const timesValue = repeat.getAttribute("times");
      const times = timesValue === null ? 2 : Number(timesValue);
      const destination = onLeft ? previous : measure;
      if (destination && Number.isSafeInteger(times) && times >= 1 && times <= 32) destination.repeatEnd = times;
      else measure.structureWarning = true;
    } else measure.structureWarning = true;
  }

  if (!ending) return;
  const type = ending.getAttribute("type");
  if (type === "start") {
    const passes = readEndingPasses(ending.getAttribute("number") ?? "");
    if (passes.length) {
      state.ending = passes;
      if (onLeft) measure.ending = passes;
    } else measure.structureWarning = true;
  } else if (type === "stop" || type === "discontinue") {
    if (onLeft) delete measure.ending;
    else if (!measure.ending) {
      const passes = readEndingPasses(ending.getAttribute("number") ?? "");
      if (passes.length) measure.ending = passes;
      measure.structureWarning = true;
    }
    state.ending = undefined;
  } else measure.structureWarning = true;
}

function readDuration(element: Element, state: PartState): number {
  if (state.divisions === undefined) throw new Error("Bản nhạc thiếu giá trị divisions để xác định trường độ.");
  const duration = decimal(childText(element, "duration"), `Trường độ của ${element.localName}`);
  const quarters = duration / state.divisions;
  if (!(quarters > 0) || quarters > MAX_MEASURE_QUARTERS) {
    throw new Error(`Trường độ của ${element.localName} nằm ngoài phạm vi hỗ trợ.`);
  }
  return quarters;
}

function parseMeasureAt(element: Element, measure: SheetMeasure, state: PartState, budget: ScoreBudget) {
  let cursor = 0;
  let extent = 0;
  let timeSignature = state.timeSignature;
  let anchor: NoteAnchor | undefined;
  const appendEvent = (event: Omit<SheetEvent, "id">): SheetEvent => {
    extent = Math.max(extent, event.onset + event.duration);
    const id = `${state.part.measures.length}:${measure.events.length + 1}`;
    const result = { id, ...event };
    measure.events.push(result);
    return result;
  };

  for (const node of children(element)) {
    if (node.localName === "attributes") {
      const divisions = child(node, "divisions");
      if (divisions) {
        state.divisions = decimal(divisions.textContent?.trim() ?? "", "Giá trị divisions");
        if (state.divisions <= 0) throw new Error("Giá trị divisions phải lớn hơn 0.");
      }
      const attributes = children(node);
      const times = attributes.filter((attribute) => attribute.localName === "time");
      const time = times.find((attribute) => !attribute.hasAttribute("number")) ??
        times.find((attribute) => attribute.getAttribute("number") === "1") ?? times[0];
      if (time) {
        state.timeSignature = child(time, "senza-misura") ? null : readMeter(time) ?? undefined;
        if (cursor <= TIMING_EPSILON) timeSignature = state.timeSignature;
      }
      for (const keyElement of attributes.filter((attribute) => attribute.localName === "key")) {
        const key = parseKey(keyElement);
        if (cursor > TIMING_EPSILON) throw new Error("Chưa hỗ trợ đổi hóa biểu giữa ô nhịp.");
        if (measure.key && (measure.key.fifths !== key.fifths || measure.key.mode !== key.mode)) {
          throw new Error("Chưa hỗ trợ nhiều hóa biểu khác nhau trong cùng một ô nhịp.");
        }
        measure.key = key;
      }
      continue;
    }

    if (node.localName === "backup" || node.localName === "forward") {
      const value = readDuration(node, state);
      cursor += node.localName === "backup" ? -value : value;
      if (cursor > MAX_MEASURE_QUARTERS || cursor < -TIMING_EPSILON) {
        throw new Error(`Vị trí của ${node.localName} nằm ngoài ô nhịp.`);
      }
      cursor = Math.max(0, cursor);
      extent = Math.max(extent, cursor);
      anchor = undefined;
      continue;
    }

    if (node.localName === "barline") {
      readBarline(node, measure, state.part.measures.at(-2), state);
      continue;
    }
    if (node.localName !== "note") continue;
    if (++budget.notes > MAX_NOTES) throw new Error("Bản nhạc có quá nhiều nốt.");
    const grace = Boolean(child(node, "grace"));
    const duration = grace ? 0 : readDuration(node, state);
    const isRest = Boolean(child(node, "rest"));
    const pitchElement = child(node, "pitch");
    if (!isRest && !pitchElement) throw new Error("Chưa hỗ trợ nốt không có cao độ ghi trên bản nhạc.");
    if (isRest && pitchElement) throw new Error("Dấu lặng có thông tin cao độ không hợp lệ.");
    const pitch = pitchElement ? parsePitch(pitchElement, node) : undefined;
    const staff = boundedText(childText(node, "staff") || "1", "Số khuông nhạc", MAX_NUMBER_LENGTH);
    const voice = boundedText(childText(node, "voice") || "1", "Mã bè nhạc", MAX_NUMBER_LENGTH);

    if (child(node, "chord")) {
      if (!anchor || anchor.isRest || !pitch || grace !== (anchor.duration === 0)) {
        throw new Error("Nốt trong hợp âm thiếu nốt đứng trước có cùng vị trí.");
      }
      // A cross-staff or shorter chord note needs its own event at the same onset.
      const group = anchor.groups.find((event) =>
        event.staff === staff && event.voice === voice && event.duration === duration);
      if (group) group.pitches.push(pitch);
      else anchor.groups.push(appendEvent({ staff, voice, onset: anchor.onset, duration, pitches: [pitch] }));
      continue;
    }

    const event = appendEvent({ staff, voice, onset: cursor, duration, pitches: pitch ? [pitch] : [] });
    anchor = { onset: cursor, duration, isRest, groups: [event] };
    cursor += duration;
    if (cursor > MAX_MEASURE_QUARTERS) throw new Error("Vị trí của nốt nằm ngoài ô nhịp.");
  }

  measure.events.sort((left, right) => left.onset - right.onset);
  return { extent, timeSignature };
}

function appendMeasure(source: Element, contents: Element | undefined, state: PartState, budget: ScoreBudget) {
  if (++budget.measures > MAX_MEASURES) throw new Error("Bản nhạc có quá nhiều ô nhịp.");
  const number = boundedText(source.getAttribute("number")?.trim() || String(state.part.measures.length + 1),
    "Số ô nhịp", MAX_NUMBER_LENGTH);
  const measure: SheetMeasure = { number, events: [] };
  if (state.pendingRepeatStart) measure.repeatStart = true;
  state.pendingRepeatStart = false;
  if (state.ending) measure.ending = state.ending;
  state.part.measures.push(measure);

  try {
    const { extent, timeSignature } = contents ? parseMeasureAt(contents, measure, state, budget) :
      { extent: 0, timeSignature: state.timeSignature };
    if (timeSignature) measure.timeSignature = timeSignature;
    if (timeSignature === null) measure.isUnmetered = true;
    const meterBeats = timeSignature ? timeSignature.beats * 4 / timeSignature.beatType : undefined;
    const isFirstWithNotes = state.part.measures.length === 1 &&
      measure.events.some((event) => event.duration > 0 && event.pitches.length > 0);
    const isPickup = extent > 0 && (source.getAttribute("implicit") === "yes" ||
      (!source.hasAttribute("implicit") && isFirstWithNotes));
    if (isPickup && (source.getAttribute("implicit") === "yes" || (meterBeats !== undefined && extent < meterBeats))) {
      measure.isPickup = true;
    }
    const playbackBeats = isPickup ? extent : Math.max(extent, meterBeats ?? 0);
    if (playbackBeats > 0) measure.playbackBeats = playbackBeats;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${state.part.name}, ô nhịp ${number}. ${message}`);
  }
}

export function parseMusicXml(xml: string): SheetScore {
  if (xml.length > MAX_XML_BYTES || new TextEncoder().encode(xml).byteLength > MAX_XML_BYTES) {
    throw new Error("Nội dung MusicXML vượt quá giới hạn 8 MiB.");
  }
  const root = parseXmlRoot(xml, "Tệp MusicXML");
  if (root.localName !== "score-partwise" && root.localName !== "score-timewise") {
    throw new Error("Tệp XML này không chứa bản nhạc MusicXML.");
  }

  const work = child(root, "work");
  const title = boundedText((work && childText(work, "work-title")) || childText(root, "movement-title"),
    "Tên bản nhạc", MAX_TITLE_LENGTH);
  const partList = child(root, "part-list");
  const parts = new Map<string, PartState>();
  const budget = { measures: 0, notes: 0 };

  function addPart(id: string, name = id): PartState {
    if (!id) throw new Error("Một phần nhạc trong MusicXML thiếu mã định danh.");
    if (parts.has(id)) throw new Error(`Mã phần nhạc ${id} bị trùng trong MusicXML.`);
    if (parts.size >= MAX_PARTS) throw new Error("Bản nhạc có quá nhiều phần nhạc.");
    const state = { part: { id, name, measures: [] } };
    parts.set(id, state);
    return state;
  }

  if (partList) {
    for (const node of children(partList)) {
      if (node.localName !== "score-part") continue;
      const id = partId(node);
      const name = boundedText(childText(node, "part-name") || id, "Tên phần nhạc", MAX_PART_NAME_LENGTH);
      addPart(id, name);
    }
  }

  if (root.localName === "score-partwise") {
    const importedParts = new Set<string>();
    for (const node of children(root)) {
      if (node.localName !== "part") continue;
      const id = partId(node);
      if (importedParts.has(id)) throw new Error(`Mã phần nhạc ${id} bị trùng trong MusicXML.`);
      importedParts.add(id);
      const state = parts.get(id) ?? addPart(id);
      for (const measure of children(node)) {
        if (measure.localName === "measure") appendMeasure(measure, measure, state, budget);
      }
    }
  } else {
    const earlierMeasures: Element[] = [];
    for (const measure of children(root)) {
      if (measure.localName !== "measure") continue;
      if (earlierMeasures.length >= MAX_MEASURES) throw new Error("Bản nhạc có quá nhiều ô nhịp.");
      const contents = new Map<string, Element>();
      for (const node of children(measure)) {
        if (node.localName !== "part") continue;
        const id = partId(node);
        if (contents.has(id)) throw new Error(`Mã phần nhạc ${id} bị trùng trong cùng một ô nhịp.`);
        contents.set(id, node);
        if (!parts.has(id)) {
          const state = addPart(id);
          for (const earlier of earlierMeasures) appendMeasure(earlier, undefined, state, budget);
        }
      }
      for (const [id, state] of parts) appendMeasure(measure, contents.get(id), state, budget);
      earlierMeasures.push(measure);
    }
  }

  const scoreParts = [...parts.values()].map(({ part }) => part).filter((part) => part.measures.length > 0);
  if (!scoreParts.length) throw new Error("Bản nhạc MusicXML không có phần nhạc nào chứa ô nhịp.");
  return { title, parts: scoreParts };
}

function readArchiveEntry(bytes: Uint8Array, path: string, limit: number): Uint8Array {
  const chunks: Uint8Array[] = [];
  const tooLarge = new Error(`Mục ${path} trong tệp MXL vượt quá giới hạn dung lượng giải nén.`);
  let size = 0;
  let entries = 0;
  let found = false;
  let finished = false;
  const archive = new Unzip((entry) => {
    if (++entries > MAX_ARCHIVE_ENTRIES) throw new Error("Tệp MXL chứa quá nhiều mục.");
    if (entry.name !== path) return;
    if (found) throw new Error(`Tệp MXL chứa nhiều mục trùng đường dẫn ${path}.`);
    found = true;
    if (entry.originalSize !== undefined && entry.originalSize > limit) throw tooLarge;
    if (entry.compression !== 0 && entry.compression !== 8) {
      throw new Error(`Mục ${path} sử dụng phương thức nén chưa được hỗ trợ.`);
    }
    entry.ondata = (error, chunk, final) => {
      if (error === tooLarge) throw tooLarge;
      if (error) throw new Error(`Mục ${path} trong tệp MXL bị hỏng.`);
      size += chunk.byteLength;
      if (size > limit) throw tooLarge;
      chunks.push(chunk);
      finished = final;
    };
    entry.start();
  });
  archive.register(UnzipInflate);

  // Input chunks cap a single inflate step before its output hits the size check.
  try {
    for (let offset = 0; offset < bytes.length; offset += ARCHIVE_CHUNK_BYTES) {
      const end = Math.min(offset + ARCHIVE_CHUNK_BYTES, bytes.length);
      archive.push(bytes.subarray(offset, end), end === bytes.length);
    }
  } catch (error) {
    if (error instanceof Error && "code" in error) throw new Error("Cấu trúc tệp MXL không hợp lệ hoặc bị thiếu dữ liệu.");
    throw error;
  }
  if (!found) throw new Error(`Tệp MXL thiếu mục ${path}.`);
  if (!finished) throw new Error(`Mục ${path} trong tệp MXL bị thiếu dữ liệu.`);

  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function decodeXml(bytes: Uint8Array): string {
  let encoding = "utf-8";
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0x3c && bytes[1] === 0)) encoding = "utf-16le";
  if ((bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[0] === 0 && bytes[1] === 0x3c)) encoding = "utf-16be";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new Error("Tệp MusicXML phải sử dụng mã hóa UTF-8 hoặc UTF-16 hợp lệ.");
  }
}

function rootfilePath(manifest: Uint8Array): string {
  const root = parseXmlRoot(decodeXml(manifest), "Tệp khai báo của MXL");
  const rootfiles = child(root, "rootfiles");
  if (root.localName !== "container" || !rootfiles) throw new Error("Tệp khai báo của MXL không hợp lệ.");
  const entries = children(rootfiles).filter((node) => node.localName === "rootfile");
  const score = entries.find((node) => node.getAttribute("media-type") === MUSICXML_MEDIA_TYPE) ??
    entries.find((node) => !node.hasAttribute("media-type"));
  const path = score?.getAttribute("full-path");
  if (!path) throw new Error("Tệp khai báo của MXL không chỉ định đường dẫn đến bản nhạc.");
  return boundedText(path, "Đường dẫn đến bản nhạc trong tệp khai báo MXL", MAX_ROOTFILE_PATH_LENGTH);
}

export async function readSheetScore(bytes: ArrayBuffer): Promise<SheetScore> {
  const input = new Uint8Array(bytes);
  const zip = input[0] === 0x50 && input[1] === 0x4b &&
    ((input[2] === 0x03 && input[3] === 0x04) || (input[2] === 0x05 && input[3] === 0x06));
  if (input.length > MAX_SHEET_FILE_BYTES) throw new Error("Tệp MusicXML vượt quá giới hạn 8 MiB.");
  if (!zip) return parseMusicXml(decodeXml(input));

  const manifest = readArchiveEntry(input, MANIFEST_PATH, MAX_MANIFEST_BYTES);
  const score = readArchiveEntry(input, rootfilePath(manifest), MAX_XML_BYTES);
  return parseMusicXml(decodeXml(score));
}
