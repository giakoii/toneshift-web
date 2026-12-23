import { deepStrictEqual, equal } from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { splitTokensByLine } from "@/lib/token-lines";
import { createConverterStore, MAX_INPUT_LENGTH, useConverterStore } from "@/store/converterStore";

beforeEach(() => useConverterStore.setState(useConverterStore.getInitialState(), true));

const noteValues = (tokens: { type: string; value: string }[]) =>
  tokens.filter((token) => token.type === "note").map((token) => token.value);

test("restores a saved library song with its exact source, mode, and target", () => {
  const inputText = "{key: Am}\r\n[Am] Một dòng\r\n[E7] Dòng tiếp theo";
  const normal = useConverterStore.getState();
  normal.setInputText("[C] Bản đang soạn");
  const saved = createConverterStore({ inputText, fromKey: "E", fromMode: "minor", toKey: "G", autoSource: false });
  const reopened = saved.getState();

  equal(reopened.inputText, inputText);
  equal(reopened.fromKey, "E");
  equal(reopened.fromMode, "minor");
  equal(reopened.toKey, "G");
  equal(reopened.autoSource, false);
  equal(reopened.detection?.autoTonic, "A");
  equal(reopened.outputTokens.map((token) => token.value).join(""), reopened.outputText);
  equal(reopened.outputText.includes("[Cm]"), true);

  reopened.setInputText("[Em] Bản đã sửa");
  equal(useConverterStore.getState().inputText, "[C] Bản đang soạn");
});

test("keeps transposed chords as tokens instead of re-parsing the output", () => {
  const store = useConverterStore.getState();
  store.setAutoSource(false);
  store.setFromKey("F#");
  store.setToKey("F");
  store.setInputText("Fa# Si");

  const { outputText, outputTokens } = useConverterStore.getState();
  equal(outputText, "Fa Sib");
  deepStrictEqual(noteValues(outputTokens), ["Fa", "Sib"]);
});

test("output tokens always join back to the output text", () => {
  const sample = "{key: Em}\n[Verse]\nEm Am B7 Em\nla la la\r\n\nG D Em";
  useConverterStore.getState().setInputText(sample);
  useConverterStore.getState().setToKey("G");

  const { outputText, outputTokens } = useConverterStore.getState();
  equal(outputTokens.map((token) => token.value).join(""), outputText);
  equal(outputTokens.length > 0, true);
});

test("swapping keys clears the source mode and keeps output tokens in sync", () => {
  const store = useConverterStore.getState();
  store.setInputText("{key: Em}\nEm Am B7 Em");
  store.setToKey("G");
  equal(useConverterStore.getState().fromMode, "minor");

  useConverterStore.getState().swapKeys();
  const state = useConverterStore.getState();
  equal(state.fromMode, null);
  equal(state.fromKey, "G");
  equal(state.toKey, "E");
  equal(state.autoSource, false);
  equal(state.outputTokens.map((token) => token.value).join(""), state.outputText);
});

test("clearAll resets output tokens", () => {
  useConverterStore.getState().setInputText("Am F C G");
  equal(useConverterStore.getState().outputTokens.length > 0, true);

  useConverterStore.getState().clearAll();
  const state = useConverterStore.getState();
  deepStrictEqual(state.outputTokens, []);
  equal(state.outputText, "");
});

test("input over the limit produces no tokens or text", () => {
  useConverterStore.getState().setInputText("Am ".repeat(MAX_INPUT_LENGTH));

  const state = useConverterStore.getState();
  deepStrictEqual(state.outputTokens, []);
  equal(state.outputText, "");
});

test("splits tokens into lines, dropping carriage returns and keeping empty lines", () => {
  const lines = splitTokensByLine([
    { type: "note", value: "Am" },
    { type: "text", value: " la\r\n\r\n" },
    { type: "note", value: "G" },
    { type: "text", value: "\r" },
    { type: "text", value: "\nend" },
  ]);

  deepStrictEqual(
    lines.map((line) => line.map((token) => token.value).join("")),
    ["Am la", "", "G", "end"],
  );
  deepStrictEqual(splitTokensByLine([]), [[]]);
});
