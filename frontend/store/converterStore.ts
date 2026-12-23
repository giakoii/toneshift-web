import { create } from "zustand";
import { detectKey } from "@/lib/detect-key";
import type { KeyMode } from "@/lib/key-spelling";
import { parseTokens, transposeParsedTokens, type Token } from "@/lib/transpose";

export const MAX_INPUT_LENGTH = 50_000;

export interface ConverterDraft {
  inputText: string;
  fromKey: string;
  fromMode: KeyMode | null;
  toKey: string;
  autoSource: boolean;
}

interface ConverterStore extends ConverterDraft {
  inputTokens: Token[];
  outputText: string;
  outputTokens: Token[];
  detection: ReturnType<typeof detectKey> | null;
  setInputText: (text: string) => void;
  setFromKey: (key: string) => void;
  setFromMode: (mode: KeyMode | null) => void;
  applySourceSuggestion: (key: string, mode: KeyMode | null) => void;
  setAutoSource: (enabled: boolean) => void;
  setToKey: (key: string) => void;
  swapKeys: () => void;
  clearAll: () => void;
}

// Recompute output whenever input or keys change
function computeOutput(tokens: Token[], from: string, to: string, mode: KeyMode | null) {
  const outputTokens = transposeParsedTokens(tokens, from, to, mode);
  return { outputTokens, outputText: outputTokens.map((token) => token.value).join("") };
}

function automaticSource(current: string, detection: ConverterStore["detection"]) {
  return {
    fromKey: detection?.autoTonic ?? current,
    fromMode: detection?.autoTonic ? detection.mode : null,
  };
}

function manualSource(state: ConverterStore, fromKey: string, fromMode: KeyMode | null) {
  return {
    autoSource: false,
    fromKey,
    fromMode,
    ...computeOutput(state.inputTokens, fromKey, state.toKey, fromMode),
  };
}

const emptyDraft: ConverterDraft = {
  inputText: "",
  fromKey: "C",
  fromMode: null,
  toKey: "G",
  autoSource: true,
};

function analyseInput(text: string) {
  const canAnalyse = text.length <= MAX_INPUT_LENGTH && Boolean(text.trim());
  const inputTokens = canAnalyse ? parseTokens(text) : [];
  return { inputTokens, detection: canAnalyse ? detectKey(text, inputTokens) : null };
}

export function createConverterStore(draft: ConverterDraft = emptyDraft) {
  const { inputText, fromKey, fromMode, toKey, autoSource } = draft;
  const analysis = analyseInput(inputText);
  return create<ConverterStore>((set) => ({
    inputText,
    fromKey,
    fromMode,
    toKey,
    autoSource,
    ...analysis,
    ...computeOutput(analysis.inputTokens, fromKey, toKey, fromMode),
    setInputText: (text) =>
      set((state) => {
        const { inputTokens, detection } = analyseInput(text);
        const source = state.autoSource
          ? automaticSource(state.fromKey, detection)
          : { fromKey: state.fromKey, fromMode: state.fromMode };
        return {
          inputText: text,
          inputTokens,
          detection,
          ...source,
          ...computeOutput(inputTokens, source.fromKey, state.toKey, source.fromMode),
        };
      }),

    setFromKey: (key) =>
      set((state) => manualSource(state, key, key === state.fromKey ? state.fromMode : null)),

    setFromMode: (mode) =>
      set((state) => manualSource(state, state.fromKey, mode)),

    applySourceSuggestion: (key, mode) =>
      set((state) => manualSource(state, key, mode)),

    setAutoSource: (enabled) =>
      set((state) => {
        if (!enabled) return { autoSource: false };
        const source = automaticSource(state.fromKey, state.detection);
        return {
          autoSource: true,
          ...source,
          ...computeOutput(state.inputTokens, source.fromKey, state.toKey, source.fromMode),
        };
      }),

    setToKey: (key) =>
      set((state) => ({
        toKey: key,
        ...computeOutput(state.inputTokens, state.fromKey, key, state.fromMode),
      })),

    swapKeys: () =>
      set((state) => ({
        autoSource: false,
        fromKey: state.toKey,
        fromMode: null,
        toKey: state.fromKey,
        ...computeOutput(state.inputTokens, state.toKey, state.fromKey, null),
      })),

    clearAll: () =>
      set((state) => ({
        inputText: "",
        inputTokens: [],
        outputText: "",
        outputTokens: [],
        detection: null,
        ...(state.autoSource ? { fromKey: "C", fromMode: null } : {}),
      })),
  }));
}

export const useConverterStore = createConverterStore();
