import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { paperActionClass } from "@/components/converter/workbenchStyles";
import type { SheetEventEdit, SheetMeasureStructureEdit } from "@/lib/sheet/edits";
import { formatSheetPitch } from "@/lib/sheet/transpose";
import type { SheetEvent, SheetMeasure, SheetPitch, SheetMeterScope, SheetStep, SheetTimeSignature } from "@/lib/sheet/types";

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
  onEdit: (measureIndex: number, eventId: string, edit: SheetEventEdit) => void;
  onStructureEdit?: (request: { measureIndex: number; edit: SheetMeasureStructureEdit }) => void;
  onSplitMeasure?: (request: { measureIndex: number; eventId: string }) => void;
  meterHint?: SheetTimeSignature;
  meterHintScope?: SheetMeterScope;
  onApplyMeterHint?: () => void;
  onPreviewAround?: (measureIndex: number) => void;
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
      <div className="col-span-3 grid gap-1 text-xs font-semibold text-muted-foreground">
        <label htmlFor="sheet-pitch-tie">Dấu nối ngân</label>
        <select id="sheet-pitch-tie" value={pitch.tie ?? ""} className={selectClass} onChange={(event) => {
          const tie = event.target.value as SheetPitch["tie"] | "";
          onChange({ ...pitch, ...(tie ? { tie } : { tie: undefined }) });
        }}>
          <option value="">Không nối</option>
          <option value="start">Bắt đầu nối</option>
          <option value="continue">Tiếp tục nối</option>
          <option value="stop">Kết thúc nối</option>
        </select>
      </div>
    </div>
  );
}

export default function SheetReview({ measures, measureIndex, playbackControls, activeEventIds, onMeasure, onEdit, onStructureEdit, onSplitMeasure, meterHint, meterHintScope, onApplyMeterHint, onPreviewAround }: Props) {
  const measure = measures[measureIndex];
  const [selection, setSelection] = useState<{ eventId: string; pitchIndex: number } | null>(null);
  const [durationMode, setDurationMode] = useState<"ripple" | "keep">("ripple");
  const [durationDraft, setDurationDraft] = useState("");
  const [meterBeatsDraft, setMeterBeatsDraft] = useState(() => String(measure?.timeSignature?.beats ?? meterHint?.beats ?? 4));
  const [meterBeatTypeDraft, setMeterBeatTypeDraft] = useState(() => String(measure?.timeSignature?.beatType ?? meterHint?.beatType ?? 4));
  const [repeatEndDraft, setRepeatEndDraft] = useState(() => measure?.repeatEnd ? String(measure.repeatEnd) : "");
  const [endingDraft, setEndingDraft] = useState(() => measure?.ending?.join(",") ?? "");
  const eventList = useRef<HTMLOListElement>(null);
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
    setDurationDraft("");
    onMeasure(index);
  }

  function chooseEvent(eventId: string, pitchIndex: number) {
    const event = measure?.events.find((item) => item.id === eventId);
    setSelection({ eventId, pitchIndex });
    setDurationDraft(event ? String(event.duration) : "");
  }

  function addPitch(event: SheetEvent) {
    const { step, alter, octave } = selectedPitch ?? { step: "C", alter: 0, octave: 4 };
    const pitch: SheetPitch = { step, alter, octave };
    onEdit(measureIndex, event.id, { pitches: [...event.pitches, pitch] });
    setSelection({ eventId: event.id, pitchIndex: event.pitches.length });
  }

  function removePitch(event: SheetEvent) {
    onEdit(measureIndex, event.id, { pitches: event.pitches.filter((_, index) => index !== selectedIndex) });
    setSelection({ eventId: event.id, pitchIndex: Math.max(0, selectedIndex - 1) });
  }

  function updateStructure(edit: SheetMeasureStructureEdit) {
    onStructureEdit?.({ measureIndex, edit });
  }

  function splitAt(eventId: string) {
    try {
      onSplitMeasure?.({ measureIndex, eventId });
    } catch {
      // The selected event remains available for a different split point.
    }
  }

  if (!measure) return <p className="text-sm/6 text-muted-foreground">Phần nhạc này chưa có ô nhịp.</p>;
  const expectedMeter = measure.timeSignature ?? (meterHintScope === "page1" ? undefined : meterHint);
  const exceedsMeter = expectedMeter && !measure.isUnmetered && !measure.isPickup &&
    (measure.playbackBeats ?? 0) > expectedMeter.beats * 4 / expectedMeter.beatType + 1e-7;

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
      {exceedsMeter && (
        <p className="text-xs/5 font-medium text-primary">Ô này có nhiều phách hơn số chỉ nhịp. Đối chiếu bản in để tách ô hoặc sửa trường độ.</p>
      )}
      {(measure.structureWarning || (!measure.timeSignature && !measure.isUnmetered)) && (
        <p role="status" className="rounded-lg border border-primary/40 bg-accent p-3 text-xs/5 text-muted-foreground">
          {measure.structureWarning ? "Ký hiệu cấu trúc cần được kiểm tra." : "Chưa nhận diện chắc số chỉ nhịp."}
          {meterHint ? ` Gợi ý ${meterHint.beats}/${meterHint.beatType}${meterHintScope === "page1" ? " từ trang đầu, cần xác nhận" : ""}.` : ""}
        </p>
      )}
      <div className="grid gap-2 rounded-lg border border-border bg-background p-3" role="group" aria-label="Cấu trúc ô nhịp">
        <p className="text-xs/5 font-semibold text-muted-foreground">Nhịp và dấu lặp</p>
        {meterHint && !measure.timeSignature && !measure.isUnmetered && (
          <button type="button" className={paperActionClass} onClick={() => updateStructure({ timeSignature: meterHint, isUnmetered: false })}>
            Dùng gợi ý nhịp {meterHint.beats}/{meterHint.beatType}
          </button>
        )}
        {meterHint && onApplyMeterHint && measures.some((item) => !item.timeSignature && !item.isUnmetered) && (
          <button type="button" className={paperActionClass} onClick={onApplyMeterHint}>
            Dùng gợi ý cho các ô chưa có số chỉ nhịp
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
            <span>Số phách</span>
            <input aria-label="Số phách" type="number" min="1" step="1" value={meterBeatsDraft} className={selectClass}
              onChange={(event) => setMeterBeatsDraft(event.currentTarget.value)}
              onBlur={() => {
                const beats = Number(meterBeatsDraft);
                if (Number.isInteger(beats) && beats > 0) updateStructure({ timeSignature: { beats, beatType: measure.timeSignature?.beatType ?? meterHint?.beatType ?? 4 }, isUnmetered: false });
              }} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
            <span>Mẫu số</span>
            <input aria-label="Mẫu số" type="number" min="1" step="1" value={meterBeatTypeDraft} className={selectClass}
              onChange={(event) => setMeterBeatTypeDraft(event.currentTarget.value)}
              onBlur={() => {
                const beatType = Number(meterBeatTypeDraft);
                if (Number.isInteger(beatType) && beatType > 0) updateStructure({ timeSignature: { beats: measure.timeSignature?.beats ?? meterHint?.beats ?? 4, beatType }, isUnmetered: false });
              }} />
          </label>
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={Boolean(measure.repeatStart)} onChange={(event) => updateStructure({ repeatStart: event.currentTarget.checked })} />
          Bắt đầu đoạn lặp tại ô này
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
          <span>Số lần phát đoạn lặp ở ô kết</span>
          <input aria-label="Số lần phát đoạn lặp" type="number" min="2" step="1" value={repeatEndDraft} className={selectClass}
            onChange={(event) => setRepeatEndDraft(event.currentTarget.value)}
            onBlur={() => updateStructure({ repeatEnd: repeatEndDraft ? Math.max(2, Number(repeatEndDraft) || 2) : undefined })} />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-muted-foreground">
          <span>Kết theo lượt, ví dụ 1 hoặc 2</span>
          <input aria-label="Kết theo lượt" inputMode="numeric" value={endingDraft} className={selectClass}
            onChange={(event) => setEndingDraft(event.currentTarget.value)}
            onBlur={() => updateStructure({ ending: endingDraft.split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value > 0) })} />
        </label>
      </div>
      <div className="grid gap-2 rounded-lg border border-border bg-background p-3" role="group" aria-label="Cách sửa trường độ">
        <p className="text-xs/5 font-semibold text-muted-foreground">Khi đổi trường độ</p>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-2 has-checked:border-primary has-checked:bg-accent">
            <input type="radio" name="sheet-duration-mode" value="ripple" checked={durationMode === "ripple"} onChange={() => setDurationMode("ripple")} />
            Dồn nốt sau
          </label>
          <label className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-2 has-checked:border-primary has-checked:bg-accent">
            <input type="radio" name="sheet-duration-mode" value="keep" checked={durationMode === "keep"} onChange={() => setDurationMode("keep")} />
            Giữ vị trí
          </label>
        </div>
      </div>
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
                    onClick={() => chooseEvent(event.id, index)}
                  >
                    {formatSheetPitch(pitch, "western")}
                  </button>
                )) : (
                  <button type="button" aria-pressed={selectedEvent?.id === event.id} aria-label={`Sửa dấu lặng tại vị trí ${event.onset}, khuông ${event.staff}, bè ${event.voice}`} className={`${paperActionClass} aria-pressed:border-primary aria-pressed:bg-accent`} onClick={() => chooseEvent(event.id, 0)}>
                    Dấu lặng
                  </button>
                )}
              </div>
              {selectedEvent?.id === event.id && (
                <div className="grid gap-2 rounded-lg border border-border bg-card p-2.5 sm:p-3">
                  <div className="grid gap-1 text-xs font-semibold text-muted-foreground">
                    <label htmlFor={`sheet-duration-${event.id}`}>Trường độ (phách nốt đen)</label>
                    <input id={`sheet-duration-${event.id}`} type="number" min="0.03125" step="any" value={durationDraft || String(event.duration)}
                      className={selectClass}
                      onChange={(change) => setDurationDraft(change.currentTarget.value)}
                      onBlur={(change) => {
                        const duration = Number(change.currentTarget.value);
                        if (Number.isFinite(duration) && duration > 0) onEdit(measureIndex, event.id, { duration, mode: durationMode });
                        else setDurationDraft(String(event.duration));
                      }}
                      onKeyDown={(change) => {
                        if (change.key === "Enter") change.currentTarget.blur();
                      }} />
                  </div>
                  {selectedPitch && (
                    <PitchEditor pitch={selectedPitch} onChange={(pitch) => onEdit(measureIndex, event.id, { pitches: event.pitches.map((current, index) => index === selectedIndex ? pitch : current) })} />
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
                    <button type="button" className={paperActionClass} onClick={() => splitAt(event.id)} disabled={!onSplitMeasure || event.onset <= 0}>
                      Tách ô tại đây
                    </button>
                    {onPreviewAround && (
                      <button type="button" className={paperActionClass} onClick={() => onPreviewAround(measureIndex)}>
                        Nghe trước và sau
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
