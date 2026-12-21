export type SheetStep = "C" | "D" | "E" | "F" | "G" | "A" | "B";

export interface SheetPitch {
  step: SheetStep;
  alter: number;
  octave: number;
  tie?: "start" | "stop" | "continue";
}

export interface SheetKey {
  fifths: number;
  mode: "major" | "minor" | null;
}

export interface SheetEvent {
  id: string;
  staff: string;
  voice: string;
  onset: number;
  duration: number;
  pitches: SheetPitch[];
}

export interface SheetTimeSignature {
  beats: number;
  beatType: number;
}

export interface SheetMeasure {
  number: string;
  key?: SheetKey;
  timeSignature?: SheetTimeSignature;
  isUnmetered?: boolean;
  isPickup?: boolean;
  repeatStart?: boolean;
  /** Total number of plays, including the first pass. */
  repeatEnd?: number;
  /** Pass numbers that use this ending. */
  ending?: number[];
  structureWarning?: boolean;
  /** Length in quarter-note units, including silence after the last event. */
  playbackBeats?: number;
  events: SheetEvent[];
}

export interface SheetPart {
  id: string;
  name: string;
  measures: SheetMeasure[];
}

export type SheetMeterScope = "page1" | "image" | "score";

export interface SheetScore {
  title: string;
  recognizedFromScan?: boolean;
  scanMeter?: SheetTimeSignature;
  scanMeterScope?: SheetMeterScope;
  parts: SheetPart[];
}
