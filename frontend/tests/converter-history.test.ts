import { deepStrictEqual, equal } from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import {
  clearHistory,
  flushConverterHistory,
  HISTORY_STORAGE_KEY,
  MAX_HISTORY,
  restoreHistoryEntry,
  startConverterHistory,
  suggestTitle,
  useHistoryStore,
} from "@/components/converter/converterHistory";
import { createConverterStore, useConverterStore } from "@/store/converterStore";

const storage = new Map<string, string>();
let quota = Infinity;
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > quota) throw new Error("QuotaExceededError");
      storage.set(key, value);
    },
  },
});

const events = new EventTarget();
globalThis.addEventListener = events.addEventListener.bind(events);
globalThis.removeEventListener = events.removeEventListener.bind(events);

let stop: () => void;
beforeEach(() => {
  storage.clear();
  quota = Infinity;
  useConverterStore.setState(useConverterStore.getInitialState(), true);
  useHistoryStore.setState({ entries: [] });
  stop = startConverterHistory();
});
afterEach(() => stop());

function convert(text: string) {
  useConverterStore.getState().setInputText(text);
  flushConverterHistory();
}
const texts = () => useHistoryStore.getState().entries.map((entry) => entry.inputText);
const stored = () => JSON.parse(storage.get(HISTORY_STORAGE_KEY)!);
function restart() {
  stop();
  useConverterStore.setState(useConverterStore.getInitialState(), true);
  useHistoryStore.setState({ entries: [] });
  stop = startConverterHistory();
}

test("keeps only the newest conversions", () => {
  for (let index = 0; index < MAX_HISTORY + 3; index++) {
    convert(`Am F C G\nbài ${index}.`);
    useConverterStore.getState().clearAll();
  }
  equal(texts().length, MAX_HISTORY);
  equal(texts()[0], `Am F C G\nbài ${MAX_HISTORY + 2}.`);
  equal(stored().entries.length, MAX_HISTORY);
});

test("skips empty, chordless and duplicate drafts, and extends the newest while typing", () => {
  convert("   ");
  convert("chỉ có lời");
  deepStrictEqual(texts(), []);

  convert("Am F");
  convert("Am F C G");
  convert("Am F C G");
  deepStrictEqual(texts(), ["Am F C G"]);

  convert("Dm G");
  convert("Am F C G");
  deepStrictEqual(texts(), ["Am F C G", "Dm G"]);
});

test("waits before recording and records what was there when the editor is cleared", () => {
  useConverterStore.getState().setInputText("Am F C G");
  deepStrictEqual(texts(), []);
  useConverterStore.getState().clearAll();
  deepStrictEqual(texts(), ["Am F C G"]);
});

test("restores an entry with its keys", () => {
  useConverterStore.getState().setAutoSource(false);
  useConverterStore.getState().setFromKey("A");
  useConverterStore.getState().setToKey("C");
  convert("Am F C G");
  useConverterStore.getState().clearAll();
  useConverterStore.getState().setAutoSource(true);
  useConverterStore.getState().setToKey("E");
  convert("Dm G");

  restoreHistoryEntry(useHistoryStore.getState().entries[1]);
  const state = useConverterStore.getState();
  equal(state.inputText, "Am F C G");
  equal(state.fromKey, "A");
  equal(state.toKey, "C");
  equal(state.autoSource, false);
  equal(state.outputTokens.map((token) => token.value).join(""), state.outputText);
});

test("persists keys and history across reloads; a detected source key is not a preference", () => {
  useConverterStore.getState().setToKey("D");
  convert("Am F C G");
  equal("fromKey" in stored(), false);
  restart();
  equal(useConverterStore.getState().toKey, "D");
  equal(useConverterStore.getState().inputText, "");
  deepStrictEqual(texts(), ["Am F C G"]);

  useConverterStore.getState().setFromKey("E");
  restart();
  equal(useConverterStore.getState().fromKey, "E");
  equal(useConverterStore.getState().autoSource, false);
});

test("clears history, including a draft still waiting to be recorded", () => {
  convert("Am F C G");
  useConverterStore.getState().setInputText("Dm G");
  clearHistory();
  flushConverterHistory();
  deepStrictEqual(texts(), []);
  deepStrictEqual(stored().entries, []);
});

test("ignores corrupt storage", () => {
  for (const value of ["{not json", "null", '{"entries":5,"toKey":"H"}', '{"entries":[null,{"inputText":3}]}']) {
    storage.set(HISTORY_STORAGE_KEY, value);
    restart();
    deepStrictEqual(texts(), []);
    equal(useConverterStore.getState().toKey, "G");
  }
});

test("drops the oldest entries when storage is full", () => {
  convert("Am F\nmột.");
  quota = storage.get(HISTORY_STORAGE_KEY)!.length + 20;
  convert("Dm G\nhai.");
  deepStrictEqual(stored().entries.map((entry: { inputText: string }) => entry.inputText), ["Dm G\nhai."]);
  quota = 0;
  convert("Em C");
  equal(texts()[0], "Em C");
});

test("stores made for library and setlist editors do not record", () => {
  const draft = createConverterStore({ inputText: "Am F", fromKey: "A", fromMode: "minor", toKey: "C", autoSource: false });
  draft.getState().setInputText("Am F C G");
  draft.getState().setToKey("D");
  flushConverterHistory();
  deepStrictEqual(texts(), []);
  equal(storage.has(HISTORY_STORAGE_KEY), false);
});

test("updates one entry while a song is edited mid-way", () => {
  const other = "Dm G\nbài khác hẳn";
  convert(other);
  const song = "Am F C G\nmột chiều mưa\nDm E Am\nem đi xa";
  convert(song);
  for (const edit of [song.slice(0, -3), song.replace("mưa", "mua"), song.replace("mưa", "nắng"), `${song.replace("mưa", "nắng")}\nC G`]) {
    convert(edit);
    deepStrictEqual(texts(), [edit, other]);
  }
});

test("starts a new entry after clear, restore or replacing the whole text", () => {
  convert("Am F C G\nbài một");
  useConverterStore.getState().clearAll();
  convert("Am F C G\nbài hai");
  equal(texts().length, 2);
  restoreHistoryEntry(useHistoryStore.getState().entries[1]);
  convert("Am F C G\nbài một sửa");
  deepStrictEqual(texts(), ["Am F C G\nbài một sửa", "Am F C G\nbài hai", "Am F C G\nbài một"]);
  // Pasting another song keeps the draft still waiting to be recorded.
  useConverterStore.getState().setInputText("Am F C G\nbài một sửa nữa");
  convert("Em Bm D\nkhác hoàn toàn");
  deepStrictEqual(texts().slice(0, 2), ["Em Bm D\nkhác hoàn toàn", "Am F C G\nbài một sửa nữa"]);
  equal(texts().length, 4);
});

test("deleting a song character by character keeps its entry", () => {
  const song = "Am F C G\nbài hát";
  convert(song);
  for (let length = song.length - 1; length >= 0; length--) {
    useConverterStore.getState().setInputText(song.slice(0, length));
  }
  deepStrictEqual(texts(), [song]);
});

test("restoring does not later save the entry again with another auto flag", () => {
  convert("Am F C G");
  restoreHistoryEntry(useHistoryStore.getState().entries[0]);
  useConverterStore.getState().clearAll();
  convert("Dm G");
  useConverterStore.getState().clearAll();
  const [newest, oldest] = useHistoryStore.getState().entries;
  restoreHistoryEntry(oldest);
  flushConverterHistory();
  deepStrictEqual(useHistoryStore.getState().entries, [newest, oldest]);
  equal(useHistoryStore.getState().entries[1].autoSource, true);
});

test("follows changes made by another tab instead of overwriting them", () => {
  const otherTab = (entries: unknown[], key: string | null = HISTORY_STORAGE_KEY) => {
    storage.set(HISTORY_STORAGE_KEY, JSON.stringify({ entries }));
    events.dispatchEvent(Object.assign(new Event("storage"), { key }));
  };
  convert("Am F C G");
  useConverterStore.getState().setInputText("Am F C G Dm");
  otherTab([]);
  flushConverterHistory();
  useConverterStore.getState().setToKey("D");
  flushConverterHistory();
  deepStrictEqual(stored().entries.map((entry: { inputText: string }) => entry.inputText), ["Am F C G Dm"]);

  useConverterStore.getState().clearAll();
  const theirs = { inputText: "Em C", fromKey: "E", fromMode: "minor", toKey: "G", autoSource: true, savedAt: 1 };
  otherTab([theirs]);
  convert("Dm G\ncủa tab này");
  deepStrictEqual(texts(), ["Dm G\ncủa tab này", "Em C"]);
});

test("clears stored history even when recording never started (logout from another page)", () => {
  convert("Am F C G");
  stop();
  useHistoryStore.setState({ entries: [] });
  clearHistory();
  deepStrictEqual(stored().entries, []);
});

test("suggests a title from the directive or the first line", () => {
  equal(suggestTitle("{key: Am}\n{title: Mưa }\nAm"), "Mưa");
  equal(suggestTitle("{key: Am}\r\n\r\nChiều nay\r\nAm"), "Chiều nay");
  equal(suggestTitle("{key: Am}"), "Bài chưa đặt tên");
});
