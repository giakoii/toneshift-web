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

export interface SheetMeasure {
  number: string;
  key?: SheetKey;
  /** Length in quarter-note units, including silence after the last event. */
  playbackBeats?: number;
  events: SheetEvent[];
}

export interface SheetPart {
  id: string;
  name: string;
  measures: SheetMeasure[];
}

export interface SheetScore {
  title: string;
  parts: SheetPart[];
}
