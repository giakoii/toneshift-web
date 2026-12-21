import type { SheetEvent, SheetMeasure } from "@/lib/sheet/types";

const MAX_OCCURRENCES = 12_000;
const MAX_TIMELINE_EVENTS = 200_000;
const MAX_TIMELINE_BEATS = 1_000_000;

export interface PerformanceMeasureOccurrence {
  occurrenceIndex: number;
  measureIndex: number;
  pass: number;
  startBeat: number;
  beats: number;
}

export interface PerformanceEvent {
  occurrence: PerformanceMeasureOccurrence;
  event: SheetEvent;
  startBeat: number;
  endBeat: number;
}

export interface PerformanceTimeline {
  measures: PerformanceMeasureOccurrence[];
  events: PerformanceEvent[];
  totalBeats: number;
}

function measureBeats(measure: SheetMeasure): number {
  const eventEnd = measure.events.reduce(
    (end, event) => Math.max(end, event.onset + event.duration),
    0,
  );
  const declared = Number.isFinite(measure.playbackBeats) ? measure.playbackBeats ?? 0 : 0;
  return Math.max(0, eventEnd, declared);
}

type OrderedMeasure = { measureIndex: number; pass: number };
type RepeatSection = { first: number; backward: number; last: number; passes: number; children: RepeatSection[] };

function measureOrder(measures: readonly SheetMeasure[]): OrderedMeasure[] {
  const opened: number[] = [];
  const sections: RepeatSection[] = [];
  let nextImplicitStart = 0;

  for (const [index, measure] of measures.entries()) {
    if (measure.repeatStart) {
      if (opened.length >= 32) throw new RangeError("Bản nhạc có quá nhiều đoạn lặp lồng nhau.");
      opened.push(index);
    }
    if (measure.repeatEnd === undefined) continue;
    const passes = measure.repeatEnd;
    if (!Number.isInteger(passes) || passes < 1 || passes > 32) {
      throw new RangeError("Số lượt lặp không hợp lệ ở ô " + measure.number + ".");
    }
    const first = opened.pop() ?? nextImplicitStart;
    sections.push({ first, backward: index, last: index, passes, children: [] });
    if (!opened.length) nextImplicitStart = index + 1;
  }

  if (opened.length) throw new RangeError("Đoạn lặp ở ô " + measures[opened[0]].number + " thiếu điểm kết thúc.");

  const roots: RepeatSection[] = [];
  const parents: RepeatSection[] = [];
  for (const section of sections.sort((a, b) => a.first - b.first)) {
    while (parents.length && section.first > parents[parents.length - 1].backward) parents.pop();
    const parent = parents.at(-1);
    if (parent && (section.first === parent.first || section.backward >= parent.backward)) {
      throw new RangeError("Các đoạn lặp giao nhau không hợp lệ.");
    }
    (parent?.children ?? roots).push(section);
    parents.push(section);
  }

  function includeTrailingEndings(siblings: RepeatSection[], limit: number) {
    for (const [position, section] of siblings.entries()) {
      const nextStart = siblings[position + 1]?.first ?? limit;
      while (section.last + 1 < nextStart && measures[section.last + 1].ending?.length) section.last++;
      includeTrailingEndings(section.children, section.backward);
    }
  }
  includeTrailingEndings(roots, measures.length);

  const expanded: OrderedMeasure[] = [];
  let processed = 0;

  function expandRange(first: number, last: number, sections: RepeatSection[], pass: number, passes: number) {
    let childIndex = 0;
    let index = first;
    while (index <= last) {
      if (++processed > MAX_OCCURRENCES * 4 || expanded.length >= MAX_OCCURRENCES) {
        throw new RangeError("Bản nhạc có quá nhiều lượt lặp để phát.");
      }
      const child = sections[childIndex];
      if (child?.first === index) {
        for (let childPass = 1; childPass <= child.passes; childPass++) {
          expandRange(child.first, child.last, child.children, childPass, child.passes);
        }
        index = child.last + 1;
        childIndex++;
        continue;
      }

      const { ending, number } = measures[index];
      if (ending?.length) {
        if (!passes || ending.some((value) => !Number.isInteger(value) || value < 1 || value > passes)) {
          throw new RangeError("Kết theo lượt ở ô " + number + " không khớp đoạn lặp.");
        }
      }
      if (!ending?.length || ending.includes(pass)) expanded.push({ measureIndex: index, pass });
      index++;
    }
  }

  expandRange(0, measures.length - 1, roots, 1, 0);
  return expanded;
}

export function buildPerformanceTimeline(measures: readonly SheetMeasure[]): PerformanceTimeline {
  const order = measureOrder(measures);
  const occurrences: PerformanceMeasureOccurrence[] = [];
  const events: PerformanceEvent[] = [];
  let scoreBeat = 0;
  let eventCount = 0;

  for (const item of order) {
    const source = measures[item.measureIndex];
    const beats = measureBeats(source);
    eventCount += source.events.length;
    if (eventCount > MAX_TIMELINE_EVENTS || scoreBeat + beats > MAX_TIMELINE_BEATS) {
      throw new RangeError("Bản nhạc quá dài để phát trong một lượt.");
    }
    const occurrence: PerformanceMeasureOccurrence = {
      occurrenceIndex: occurrences.length,
      measureIndex: item.measureIndex,
      pass: item.pass,
      startBeat: scoreBeat,
      beats,
    };
    occurrences.push(occurrence);
    for (const event of source.events) {
      events.push({
        occurrence,
        event,
        startBeat: scoreBeat + event.onset,
        endBeat: scoreBeat + event.onset + event.duration,
      });
    }
    scoreBeat += beats;
  }

  return { measures: occurrences, events, totalBeats: scoreBeat };
}
