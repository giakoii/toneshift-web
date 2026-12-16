import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { detectKey } from "@/lib/detect-key";
import { formatKeyLabel, getKeySpelling } from "@/lib/key-spelling";
import { readNote, transposeText } from "@/lib/transpose";
import { MAX_INPUT_LENGTH, useConverterStore } from "@/store/converterStore";

const eMajor = "Mi Fa# Sol# La Si Đô# Rê# Mi";
const eMinor = "Mi Fa# Sol La Si Đô Rê Mi";
const eHarmonicMinor = "E F# G A B C D# E";
const axis = "Am F C G";

beforeEach(() => useConverterStore.setState(useConverterStore.getInitialState(), true));

test("recognises major and minor in full note sequences", () => {
  for (const [input, mode] of [
    [eMajor, "major"],
    [eMinor, "minor"],
    [eHarmonicMinor, "minor"],
    ["E F# G# A B C# D# E", "major"],
    ["Mi4 Fa#4 Sol#4 La4 Si4 Đô#5 Rê#5 Mi5", "major"],
    ["E4 F#4 G4 A4 B4 C5 D5 E5", "minor"],
  ]) {
    const result = detectKey(input);
    equal(result.autoTonic, "E", input);
    equal(result.mode, mode, input);
  }
});

test("recognises both modes in chord progressions with a cadence", () => {
  const major = detectKey("E A B7 E");
  const minor = detectKey("Em Am B7 Em");
  deepStrictEqual([major.autoTonic, major.mode], ["E", "major"]);
  deepStrictEqual([minor.autoTonic, minor.mode], ["E", "minor"]);
});

test("offers the relative keys without applying either to a four-chord loop", () => {
  for (const [index, major] of CHROMATIC_SCALE.entries()) {
    const minor = CHROMATIC_SCALE[(index + 9) % 12];
    for (const rotation of [axis, "C G Am F", "G Am F C", "F C G Am", `${axis} ${axis}`, "Am Am F C G Am"]) {
      const input = transposeText(rotation, "C", major);
      const detection = detectKey(input);
      equal(detection.autoTonic, null, input);
      deepStrictEqual(new Set(detection.candidates.map(({ tonic, mode }) => `${tonic} ${mode}`)),
        new Set([`${minor} minor`, `${major} major`]), input);
    }
  }
});

test("does not set a tonic from short, repeated or nonmusical input", () => {
  for (const input of [
    "[C]", "[Am] [Am] [Am]", "Dm G", "G7 C", "Cmaj7 Fmaj7", "C D E G A C",
    "C4 D4 E4", "C4 E4 G4 C5", "C4 D4 E4 F4 G4 A4", "Em", "Em về phố.", "G|--0--|\nD|-----|",
  ]) {
    equal(detectKey(input).autoTonic, null, input);
  }
});

test("uses valid ChordPro key metadata and defers when declarations differ", () => {
  const declared = detectKey("{title: C}\n{key:Em}\nEm Am B7 Em");
  deepStrictEqual([declared.source, declared.autoTonic, declared.mode], ["metadata", "E", "minor"]);
  const changes = detectKey("{key: Em}\nEm Am\n{meta: key C}\nC F G7 C");
  equal(changes.autoTonic, null);
  deepStrictEqual(changes.candidates.map(({ tonic, mode }) => [tonic, mode]), [["E", "minor"], ["C", "major"]]);
  equal(detectKey("{title: Guess {key: Em}}").autoTonic, null);
  const sameTonic = detectKey("{key: Am}\n{key: A}");
  deepStrictEqual([sameTonic.autoTonic, sameTonic.mode], ["A", null]);
  equal(transposeText("{title: C}\n{key:Em}\nEm Am B7 Em", "E", "G", "minor"),
    "{title: C}\n{key:Gm}\nGm Cm D7 Gm");
});

test("infers the tonic and mode for synthetic scales transposed through all 12 tonics", () => {
  for (const tonic of CHROMATIC_SCALE) {
    for (const mode of ["major", "minor"] as const) {
      const seed = mode === "major" ? "C D E F G A B C" : "C D Eb F G Ab Bb C";
      const input = transposeText(seed, "C", tonic, mode);
      const result = detectKey(input);
      deepStrictEqual([result.autoTonic, result.mode], [tonic, mode], input);
    }
  }
});

test("auto applies the detected tonic and mode without changing the selected target", () => {
  const store = useConverterStore;
  store.getState().setInputText(eMajor);
  const major = store.getState();
  deepStrictEqual([major.fromKey, major.toKey, major.fromMode], ["E", "G", "major"]);
  equal(major.outputText, "Sol La Si Đô Rê Mi Fa# Sol");
  store.getState().setToKey("C");
  store.getState().setInputText(eMinor);
  const minor = store.getState();
  deepStrictEqual([minor.fromKey, minor.toKey, minor.fromMode], ["E", "C", "minor"]);
  equal(minor.outputText, "Đô Rê Mib Fa Sol Lab Sib Đô");
});

test("ambiguous input preserves selected tonics and only offers suggestions", () => {
  const store = useConverterStore;
  store.getState().setInputText(eMajor);
  store.getState().setToKey("F");
  store.getState().setInputText(axis);
  const current = store.getState();
  deepStrictEqual([current.fromKey, current.toKey, current.fromMode], ["E", "F", null]);
  ok(current.detection?.candidates.length);
  current.applySourceSuggestion("A", "minor");
  const chosen = store.getState();
  deepStrictEqual([chosen.fromKey, chosen.toKey, chosen.fromMode, chosen.autoSource], ["A", "F", "minor", false]);
});

test("honours manual selection until auto is re-enabled, and preserves target on clear", () => {
  const store = useConverterStore;
  store.getState().setToKey("A");
  store.getState().setFromKey("C");
  store.getState().setInputText(eMinor);
  equal(store.getState().fromKey, "C");
  store.getState().setAutoSource(true);
  deepStrictEqual([store.getState().fromKey, store.getState().fromMode], ["E", "minor"]);
  store.getState().clearAll();
  deepStrictEqual([store.getState().toKey, store.getState().inputText, store.getState().detection], ["A", "", null]);
});

test("does not infer or transpose above the existing input limit", () => {
  useConverterStore.getState().setInputText(eMajor.padEnd(MAX_INPUT_LENGTH + 1, " "));
  const { detection, fromKey, toKey, outputText } = useConverterStore.getState();
  deepStrictEqual([detection, fromKey, toKey, outputText], [null, "C", "G", ""]);
});

test("swapping tonics clears the previous source mode and stops auto-selection", () => {
  useConverterStore.getState().setInputText(eMinor);
  useConverterStore.getState().swapKeys();
  const { fromKey, toKey, fromMode, autoSource } = useConverterStore.getState();
  deepStrictEqual([fromKey, toKey, fromMode, autoSource], ["G", "E", null, false]);
});

test("spells diatonic notes and raised minor degrees without changing chord quality", () => {
  equal(formatKeyLabel("G", "minor"), "G (Sol thứ)");
  equal(transposeText("E F# G A B C D# E", "E", "G", "minor"), "G A Bb C D Eb F# G");
  equal(transposeText("Em Am B7/D# Em", "E", "G", "minor"), "Gm Cm D7/F# Gm");
  equal(transposeText("[C] Em về [G] phố", "C", "D", "major"), "[D] Em về [A] phố");
  equal(transposeText("Em Am B7 Em", "E", "E", "minor"), "Em Am B7 Em");
  equal(getKeySpelling("G#", "minor").notes.get(7), "F##");
  equal(readNote("F##")?.pitchClass, 7);
  equal(readNote("F♯♯")?.pitchClass, 7);
});

test("maintains semitone accuracy for every tonic pair in both modes", () => {
  for (const [fromIndex, from] of CHROMATIC_SCALE.entries()) {
    for (const [toIndex, to] of CHROMATIC_SCALE.entries()) {
      for (const mode of ["major", "minor", null] as const) {
        const output = transposeText("C G Am", from, to, mode).split(" ");
        const shift = (toIndex - fromIndex + 12) % 12;
        deepStrictEqual(output.map((symbol) => readNote(symbol)?.pitchClass),
          [shift, (shift + 7) % 12, (shift + 9) % 12], `${from} → ${to} (${mode})`);
        equal(readNote(output[2])?.quality, "m");
      }
    }
  }
});
