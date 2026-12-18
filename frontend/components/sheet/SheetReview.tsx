import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { paperActionClass } from "@/components/converter/workbenchStyles";
import { formatSheetPitch } from "@/lib/sheet/transpose";
import type { SheetEvent, SheetMeasure, SheetPitch, SheetStep } from "@/lib/sheet/types";

const steps: SheetStep[] = ["C", "D", "E", "F", "G", "A", "B"];
const accidentals = [
  { value: -3, label: "Giáng ba (♭♭♭)" },
  { value: -2, label: "Giáng kép (♭♭)" },
  { value: -1, label: "Giáng (♭)" },
  { value: 0, label: "Tự nhiên" },
  { value: 1, label: "Thăng (♯)" },
  { value: 2, label: "Thăng kép (♯♯)" },
  { value: 3, label: "Thăng ba (♯♯♯)" },
];
const octaves = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const selectClass = "min-h-11 w-full min-w-0 cursor-pointer rounded-lg border border-border bg-background px-2.5 text-sm text-foreground";

type Props = {
  measures: readonly SheetMeasure[];
  measureIndex: number;
  playbackControls: ReactNode;
  activeEventIds: ReadonlySet<string>;
  onMeasure: (index: number) => void;
  onEdit: (eventId: string, pitches: SheetPitch[]) => void;
};

function PitchEditor({ pitch, onChange }: { pitch: SheetPitch; onChange: (pitch: SheetPitch) => void }) {
  return (
    <div className="grid grid-cols-[1fr_1.55fr_1fr] gap-2">
      <div className="grid gap-1 text-xs font-semibold text-muted-foreground">
        <label htmlFor="sheet-pitch-step">Tên nốt</label>
        <select id="sheet-pitch-step" value={pitch.step} className={selectClass} onChange={(event) => onChange({ ...pitch, step: event.target.value as SheetStep })}>
          {steps.map((step) => <option value={step} key={step}>{step}</option>)}
        </select>
      </div>
      <div className="grid gap-1 text-xs font-semibold text-muted-foreground">
        <label htmlFor="sheet-pitch-accidental">Dấu hóa</label>
        <select id="sheet-pitch-accidental" value={pitch.alter} className={selectClass} onChange={(event) => onChange({ ...pitch, alter: Number(event.target.value) })}>
          {!accidentals.some(({ value }) => value === pitch.alter) && <option value={pitch.alter}>{pitch.alter}</option>}
          {accidentals.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-1 text-xs font-semibold text-muted-foreground">
        <label htmlFor="sheet-pitch-octave">Quãng tám</label>
        <select id="sheet-pitch-octave" value={pitch.octave} className={selectClass} onChange={(event) => onChange({ ...pitch, octave: Number(event.target.value) })}>
          {!octaves.includes(pitch.octave) && <option value={pitch.octave}>{pitch.octave}</option>}
          {octaves.map((octave) => <option value={octave} key={octave}>{octave}</option>)}
        </select>
      </div>
    </div>
  );
}

export default function SheetReview({ measures, measureIndex, playbackControls, activeEventIds, onMeasure, onEdit }: Props) {
  const [selection, setSelection] = useState<{ eventId: string; pitchIndex: number } | null>(null);
  const eventList = useRef<HTMLOListElement>(null);
  const measure = measures[measureIndex];
  const selectedEvent = measure?.events.find(({ id }) => id === selection?.eventId);
  const selectedIndex = selection?.pitchIndex ?? 0;
  const selectedPitch = selectedEvent?.pitches[selectedIndex];

  useEffect(() => {
    const list = eventList.current;
    const row = list?.querySelector<HTMLElement>('[data-playing="true"]');
    if (!list || !row) return;

    const visible = list.getBoundingClientRect();
    const playing = row.getBoundingClientRect();
    if (playing.top < visible.top) list.scrollTop += playing.top - visible.top;
    else if (playing.bottom > visible.bottom) list.scrollTop += playing.bottom - visible.bottom;
  }, [activeEventIds]);

  function chooseMeasure(index: number) {
    setSelection(null);
    onMeasure(index);
  }

  function addPitch(event: SheetEvent) {
    const { step, alter, octave } = selectedPitch ?? { step: "C", alter: 0, octave: 4 };
    const pitch: SheetPitch = { step, alter, octave };
    onEdit(event.id, [...event.pitches, pitch]);
    setSelection({ eventId: event.id, pitchIndex: event.pitches.length });
  }

  function removePitch(event: SheetEvent) {
    onEdit(event.id, event.pitches.filter((_, index) => index !== selectedIndex));
    setSelection({ eventId: event.id, pitchIndex: Math.max(0, selectedIndex - 1) });
  }

  if (!measure) return <p className="text-sm/6 text-muted-foreground">Phần nhạc này chưa có ô nhịp.</p>;

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-[auto_1fr_auto] items-end gap-2">
        <button type="button" aria-label="Ô nhịp trước" className={`${paperActionClass} min-w-11 !px-2`} onClick={() => chooseMeasure(measureIndex - 1)} disabled={measureIndex === 0}>
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <div className="grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground">
          <label htmlFor="sheet-measure">Ô nhịp</label>
          <select id="sheet-measure" value={measureIndex} className={selectClass} onChange={(event) => chooseMeasure(Number(event.target.value))}>
            {measures.map(({ number }, index) => <option value={index} key={index}>Ô {number} ({index + 1}/{measures.length})</option>)}
          </select>
        </div>
        <button type="button" aria-label="Ô nhịp kế tiếp" className={`${paperActionClass} min-w-11 !px-2`} onClick={() => chooseMeasure(measureIndex + 1)} disabled={measureIndex === measures.length - 1}>
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      {playbackControls}
      {measure.events.length === 0 ? (
        <p className="rounded-lg border border-border bg-background p-3 text-sm/6 text-muted-foreground">Ô nhịp này trống trong phần đang chọn.</p>
      ) : (
        <ol ref={eventList} className="max-h-[28rem] divide-y divide-border overflow-y-auto rounded-lg border border-border bg-background" aria-label={`Nốt trong ô ${measure.number}`}>
          {measure.events.map((event) => (
            <li key={event.id} data-playing={activeEventIds.has(event.id) ? "true" : undefined}
              className="grid gap-2 border-l-2 border-l-transparent p-3 data-[playing=true]:border-l-primary data-[playing=true]:bg-accent">
              <p className="text-xs/5 text-muted-foreground wrap-anywhere">
                Khuông {event.staff} · Bè {event.voice} · Vị trí {event.onset} · Độ dài {event.duration} phách nốt đen
              </p>
              <div className="flex flex-wrap gap-2">
                {event.pitches.length ? event.pitches.map((pitch, index) => (
                  <button
                    type="button"
                    key={index}
                    aria-pressed={selectedEvent?.id === event.id && selectedIndex === index}
                    aria-label={`Sửa nốt ${formatSheetPitch(pitch, "western")} tại vị trí ${event.onset}, khuông ${event.staff}, bè ${event.voice}`}
                    className={`${paperActionClass} min-w-11 font-mono aria-pressed:border-primary aria-pressed:bg-accent`}
                    onClick={() => setSelection({ eventId: event.id, pitchIndex: index })}
                  >
                    {formatSheetPitch(pitch, "western")}
                  </button>
                )) : (
                  <button type="button" aria-pressed={selectedEvent?.id === event.id} aria-label={`Sửa dấu lặng tại vị trí ${event.onset}, khuông ${event.staff}, bè ${event.voice}`} className={`${paperActionClass} aria-pressed:border-primary aria-pressed:bg-accent`} onClick={() => setSelection({ eventId: event.id, pitchIndex: 0 })}>
                    Dấu lặng
                  </button>
                )}
              </div>
              {selectedEvent?.id === event.id && (
                <div className="grid gap-2 rounded-lg border border-border bg-card p-2.5 sm:p-3">
                  {selectedPitch && (
                    <PitchEditor pitch={selectedPitch} onChange={(pitch) => onEdit(event.id, event.pitches.map((current, index) => index === selectedIndex ? pitch : current))} />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={paperActionClass} onClick={() => addPitch(event)}>
                      <Plus size={16} aria-hidden="true" /> {selectedPitch ? "Thêm nốt cùng lúc" : "Đổi thành nốt"}
                    </button>
                    {selectedPitch && (
                      <button type="button" className={paperActionClass} onClick={() => removePitch(event)}>
                        <Trash2 size={16} aria-hidden="true" /> {event.pitches.length === 1 ? "Đổi thành dấu lặng" : "Bỏ nốt đang chọn"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
