// Recent conversions and key preferences of the main converter only.
// localStorage, not cookies: a cookie holds about 4 KB and travels with every request,
// while a single song may be 50,000 characters.
import { create } from "zustand";
import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { MAX_INPUT_LENGTH, useConverterStore, type ConverterDraft } from "@/store/converterStore";

export const HISTORY_STORAGE_KEY = "toneshift-converter-storage";
export const MAX_HISTORY = 10;
const RECORD_DELAY_MS = 1500;

export type HistoryEntry = ConverterDraft & { savedAt: number };

export const useHistoryStore = create<{ entries: HistoryEntry[] }>(() => ({ entries: [] }));

export function draftSignature({ inputText, fromKey, fromMode, toKey }: ConverterDraft): string {
  return JSON.stringify([inputText, fromKey, fromMode, toKey]);
}

export function directiveTitle(text: string): string | undefined {
  return /^[ \t]*\{[ \t]*(?:title|t)[ \t]*:([^}\r\n]*)\}/im.exec(text)?.[1].trim() || undefined;
}

/** The `{title:}` directive, else the first line that is not a directive. */
export function suggestTitle(text: string): string {
  const firstLine = text.split("\n").map((line) => line.trim()).find((line) => line && !line.startsWith("{"));
  return (directiveTitle(text) ?? firstLine ?? "Bài chưa đặt tên").slice(0, 120).trim();
}

const isKey = (value: unknown): value is string => CHROMATIC_SCALE.includes(value as string);
const isMode = (value: unknown) => value === null || value === "major" || value === "minor";

function isEntry(value: unknown): value is HistoryEntry {
  const entry = value as Partial<HistoryEntry> | null;
  return typeof entry?.inputText === "string" && Boolean(entry.inputText.trim()) &&
    entry.inputText.length <= MAX_INPUT_LENGTH && isKey(entry.fromKey) && isKey(entry.toKey) &&
    isMode(entry.fromMode) && typeof entry.autoSource === "boolean" && typeof entry.savedAt === "number";
}

function read(): Partial<ConverterDraft> & { entries: HistoryEntry[] } {
  try {
    const data = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) ?? "{}");
    return { ...data, entries: Array.isArray(data.entries) ? data.entries.filter(isEntry).slice(0, MAX_HISTORY) : [] };
  } catch {
    return { entries: [] };
  }
}

function write() {
  const { fromKey, fromMode, toKey, autoSource } = useConverterStore.getState();
  // A detected source key belongs to its text; only a manual one is a preference.
  const preferences = autoSource ? { toKey, autoSource } : { toKey, autoSource, fromKey, fromMode };
  let { entries } = useHistoryStore.getState();
  for (;;) {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify({ ...preferences, entries }));
      return;
    } catch {
      // Over quota: drop the oldest. Storage may also be unavailable; history then lasts until reload.
      if (!entries.length) return;
      entries = entries.slice(0, -1);
    }
  }
}

/** Little shared text at both ends means another song was put in the editor, not an edit of this one. */
function isReplacement(before: string, after: string): boolean {
  const length = Math.min(before.length, after.length);
  let start = 0;
  while (start < length && before[start] === after[start]) start++;
  let end = 0;
  while (start + end < length && before.at(-1 - end) === after.at(-1 - end)) end++;
  return (start + end) * 2 <= length;
}

/** Signature of the entry the current editing session updates in place. */
let session: string | null = null;
let pending: ConverterDraft | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let stop: (() => void) | undefined;

function cancelPending() {
  clearTimeout(timer);
  pending = null;
}

function record(draft: ConverterDraft) {
  const { entries } = useHistoryStore.getState();
  const signature = draftSignature(draft);
  const previous = session;
  session = signature;
  const head = entries[0];
  if (head && previous === signature && draftSignature(head) === signature) return;

  const older = entries.filter((entry) => {
    const other = draftSignature(entry);
    return other !== signature && other !== previous;
  });
  useHistoryStore.setState({ entries: [{ ...draft, savedAt: Date.now() }, ...older].slice(0, MAX_HISTORY) });
  write();
}

export function flushConverterHistory() {
  const draft = pending;
  cancelPending();
  if (draft) record(draft);
}

function toDraft({ inputText, fromKey, fromMode, toKey, autoSource }: ConverterDraft): ConverterDraft {
  return { inputText, fromKey, fromMode, toKey, autoSource };
}

/** Restores preferences and starts recording. Call on the client only, after hydration. */
export function startConverterHistory(): () => void {
  if (stop) return stop;

  const saved = read();
  useHistoryStore.setState({ entries: saved.entries });
  const converter = useConverterStore.getState();
  if (saved.autoSource === false && isKey(saved.fromKey) && isMode(saved.fromMode)) {
    converter.applySourceSuggestion(saved.fromKey, saved.fromMode ?? null);
  }
  if (isKey(saved.toKey)) converter.setToKey(saved.toKey);

  const unsubscribe = useConverterStore.subscribe((state, previous) => {
    const keysChanged = state.fromKey !== previous.fromKey || state.fromMode !== previous.fromMode ||
      state.toKey !== previous.toKey;
    if (keysChanged || state.autoSource !== previous.autoSource) write();
    if (!keysChanged && state.inputText === previous.inputText) return;

    if (!state.inputText) {
      // Deleting a song character by character must not shrink its entry to the last few letters.
      const leftover = pending?.inputText;
      if (leftover && useHistoryStore.getState().entries.some((entry) =>
        entry.inputText.length > leftover.length && entry.inputText.startsWith(leftover))) cancelPending();
      // Otherwise clearing the editor records what was there without waiting.
      flushConverterHistory();
      session = null;
      return;
    }
    if (previous.inputText && isReplacement(previous.inputText, state.inputText)) {
      flushConverterHistory();
      session = null;
    }
    cancelPending();
    // Only text with chords counts as a conversion.
    if (state.inputTokens.some((token) => token.type === "note")) {
      pending = toDraft(state);
      timer = setTimeout(flushConverterHistory, RECORD_DELAY_MS);
    }
  });
  // Another tab changed the history; writing our stale copy would undo that.
  const sync = (event: Event) => {
    const { key } = event as StorageEvent;
    if (key !== null && key !== HISTORY_STORAGE_KEY) return;
    const { entries } = read();
    if (!entries.length) {
      cancelPending();
      session = null;
    }
    useHistoryStore.setState({ entries });
  };
  globalThis.addEventListener?.("pagehide", flushConverterHistory);
  globalThis.addEventListener?.("storage", sync);

  stop = () => {
    cancelPending();
    session = null;
    globalThis.removeEventListener?.("storage", sync);
    unsubscribe();
    globalThis.removeEventListener?.("pagehide", flushConverterHistory);
    stop = undefined;
  };
  return stop;
}

export function restoreHistoryEntry(entry: HistoryEntry) {
  flushConverterHistory();
  const converter = useConverterStore.getState();
  useConverterStore.setState({ autoSource: false });
  converter.setInputText(entry.inputText);
  converter.applySourceSuggestion(entry.fromKey, entry.fromMode);
  converter.setToKey(entry.toKey);
  useConverterStore.setState({ autoSource: entry.autoSource });
  // The restored song is already in history; editing it starts a new entry.
  cancelPending();
  session = null;
}

export function removeHistoryEntry(entry: HistoryEntry) {
  // By content: another tab may have reloaded the list since `entry` was read.
  const signature = draftSignature(entry);
  useHistoryStore.setState(({ entries }) => ({ entries: entries.filter((item) => draftSignature(item) !== signature) }));
  write();
}

export function clearHistory() {
  cancelPending();
  session = null;
  useHistoryStore.setState({ entries: [] });
  write();
}
