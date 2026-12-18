import { ArrowRight, Clipboard, Download, Music2, Play, SlidersHorizontal, Square } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { paperActionClass, primaryActionClass } from "@/components/converter/workbenchStyles";
import { WESTERN_TO_VIET } from "@/constants/musical-keys";
import type { KeyMode } from "@/lib/key-spelling";
import { MAX_SHEET_TITLE_LENGTH } from "@/lib/sheet/files";
import { DEFAULT_PLAYBACK_BPM, MAX_PLAYBACK_BPM, MIN_PLAYBACK_BPM } from "@/lib/sheet/playback";
import { detectSheetKey, formatSheetEvents, formatSheetPitch, transposeSheetPitch } from "@/lib/sheet/transpose";
import type { SheetNotation, SheetTransposition } from "@/lib/sheet/transpose";
import type { SheetEvent, SheetPart, SheetPitch, SheetScore } from "@/lib/sheet/types";
import SheetReview from "./SheetReview";
import { useSheetPlayback, type SheetPlaybackMode, type SheetPlaybackScope } from "./useSheetPlayback";

const cardClass = "grid min-w-0 content-start gap-3 rounded-xl border border-border bg-card p-4 lg:gap-4 lg:p-6";
const captionClass = "grid min-w-0 gap-1 text-xs font-semibold text-muted-foreground";
const selectClass = "min-h-11 w-full min-w-0 cursor-pointer rounded-lg border border-border bg-background px-2.5 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-55";
const majorKeys = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B", "Cb"];
const minorKeys = ["C", "C#", "D", "D#", "Eb", "E", "F", "F#", "G", "G#", "Ab", "A", "A#", "Bb", "B"];
const allKeys = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B", "Cb"];

type Source = { tonic: string; mode: KeyMode | null };
type OutputMode = "original" | "transpose";
type Conversion = { text: Record<SheetNotation, string>; transposition: SheetTransposition };

function specificKeyLabel(tonic: string, mode: KeyMode | null) {
  const letter = tonic[0];
  const accidental = tonic.slice(1).replace(/#/g, "♯").replace(/b/g, "♭");
  const name = `${WESTERN_TO_VIET[letter] ?? letter}${accidental}`;
  const modeLabel = mode === "major" ? " trưởng" : mode === "minor" ? " thứ" : "";
  return `${letter}${accidental} (${name}${modeLabel})`;
}

function keyOptions(mode: KeyMode | null, selection: string) {
  const keys = mode === "major" ? majorKeys : mode === "minor" ? minorKeys : allKeys;
  const values = selection && !keys.includes(selection) ? [...keys, selection] : keys;
  return values.map((value) => ({ value, label: specificKeyLabel(value, mode) }));
}

function createOutput(part: SheetPart, notation: SheetNotation, transposition?: SheetTransposition) {
  const lanes = new Map<string, { label: string; bars: Map<number, SheetEvent[]> }>();
  for (const [index, measure] of part.measures.entries()) {
    for (const event of measure.events) {
      const key = JSON.stringify([event.staff, event.voice]);
      let lane = lanes.get(key);
      if (!lane) {
        lane = { label: `Khuông ${event.staff} · Bè ${event.voice}`, bars: new Map() };
        lanes.set(key, lane);
      }
      const events = lane.bars.get(index);
      if (events) events.push(event);
      else lane.bars.set(index, [event]);
    }
  }

  if (lanes.size === 1) {
    const measures = part.measures.map(({ events }) => formatSheetEvents(events, notation, transposition));
    const lines: string[] = [];
    for (let start = 0; start < measures.length; start += 4) {
      lines.push(`| ${measures.slice(start, start + 4).join(" | ")} |`);
    }
    return lines.join("\n");
  }

  return [...lanes.values()].map(({ label, bars }) => {
    const lines = [label];
    let start = 0;
    let last = -1;
    let run: string[] = [];
    function appendRun() {
      if (!run.length) return;
      lines.push(`Ô ${part.measures[start].number} | ${run.join(" | ")} |`);
      run = [];
    }

    for (const [index, events] of bars) {
      if (index !== last + 1 || run.length === 4) appendRun();
      if (!run.length) start = index;
      run.push(formatSheetEvents(events, notation, transposition));
      last = index;
    }
    appendRun();
    return lines.join("\n");
  }).join("\n\n");
}

function makeDownloadName(stem: string, outputMode: OutputMode) {
  const suffix = outputMode === "original" ? "not-goc" : "doi-tone";
  return `${stem}-${suffix}.txt`;
}

function sanitizeFileStem(stem: string) {
  const cleaned = stem.replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, "").trim().replace(/^[. ]+|[. ]+$/g, "");
  if (!cleaned) return "";
  const safe = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:[. ]|$)/i.test(cleaned) ? "_" + cleaned : cleaned;
  const bytes = new Uint8Array(240);
  const { written } = new TextEncoder().encodeInto(safe, bytes);
  return new TextDecoder().decode(bytes.subarray(0, written)).trimEnd();
}

function downloadText(text: string, downloadName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = downloadName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SheetWorkspace({ score, fileName, titleSuggestion }: { score: SheetScore; fileName: string; titleSuggestion: string }) {
  const [partIndex, setPartIndex] = useState(() =>
    Math.max(0, score.parts.findIndex(({ measures }) => measures.some(({ events }) => events.length))),
  );
  const [staff, setStaff] = useState("");
  const [voice, setVoice] = useState("");
  const [measureIndex, setMeasureIndex] = useState(0);
  const [edits, setEdits] = useState<Map<number, Map<string, SheetPitch[]>>>(() => new Map());
  const [outputMode, setOutputMode] = useState<OutputMode>("original");
  const [manual, setManual] = useState<Source | null>(null);
  const [destination, setDestination] = useState("");
  const [direction, setDirection] = useState<SheetTransposition["direction"]>("up");
  const [notation, setNotation] = useState<SheetNotation>("solfege");
  const [result, setResult] = useState<Conversion | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [conversionError, setConversionError] = useState("");
  const [title, setTitle] = useState(() => titleSuggestion.slice(0, MAX_SHEET_TITLE_LENGTH).replace(/\p{Cs}$/u, ""));
  const [tempo, setTempo] = useState(DEFAULT_PLAYBACK_BPM);
  const [playbackScope, setPlaybackScope] = useState<SheetPlaybackScope>("measure");
  const outputRef = useRef<HTMLTextAreaElement>(null);
  const downloadDialog = useRef<HTMLDialogElement>(null);
  const playback = useSheetPlayback();

  const part = useMemo(() => {
    const original = score.parts[partIndex];
    const changed = edits.get(partIndex);
    if (!original || !changed?.size) return original;
    return {
      ...original,
      measures: original.measures.map((measure) => ({
        ...measure,
        events: measure.events.map((event) => {
          const pitches = changed.get(event.id);
          return pitches ? { ...event, pitches } : event;
        }),
      })),
    };
  }, [edits, partIndex, score.parts]);

  const allEvents = useMemo(() => part?.measures.flatMap(({ events }) => events) ?? [], [part]);
  const staffs = [...new Set(allEvents.map((event) => event.staff))];
  const voices = [...new Set(allEvents.filter((event) => !staff || event.staff === staff).map((event) => event.voice))];
  const filtered = useMemo(() => part && (staff || voice) ? {
    ...part,
    measures: part.measures.map((measure) => ({
      ...measure,
      events: measure.events.filter((event) => (!staff || staff === event.staff) && (!voice || voice === event.voice)),
    })),
  } : part, [part, staff, voice]);

  const detected = useMemo(() => outputMode === "transpose" && part
    ? detectSheetKey(part, { staff: staff || undefined, voice: voice || undefined })
    : null, [outputMode, part, staff, voice]);
  const source = manual ?? { tonic: detected?.tonic ?? "", mode: detected?.mode ?? null };
  const hasEvents = filtered?.measures.some(({ events }) => events.length);
  const currentMeasure = filtered?.measures[measureIndex];
  const canListen = playbackScope === "score"
    ? Boolean(filtered?.measures.some(({ events }) => events.some(({ pitches }) => pitches.length)))
    : Boolean(currentMeasure?.events.some(({ pitches }) => pitches.length));
  const playingTransposition = playback.mode === "transpose" ? result?.transposition : undefined;
  const soundingPitches = playback.activeEventIds.size
    ? [...new Set(currentMeasure?.events
      .filter(({ id }) => playback.activeEventIds.has(id))
      .flatMap(({ pitches }) => pitches.map((pitch) =>
        formatSheetPitch(playingTransposition ? transposeSheetPitch(pitch, playingTransposition) : pitch, "western"),
      )))].join(" · ")
    : "";
  const ready = Boolean(source.tonic && destination && hasEvents);
  const output = useMemo(() => {
    if (outputMode === "transpose") return result?.text[notation] ?? "";
    return filtered && hasEvents ? createOutput(filtered, notation) : "";
  }, [outputMode, result, notation, filtered, hasEvents]);
  const defaultName = makeDownloadName(fileName.replace(/\.[^.]+$/, "") || "bannhac", outputMode);
  const safeTitle = sanitizeFileStem(title);
  const titleName = safeTitle ? makeDownloadName(safeTitle, outputMode) : "";

  function changeOutputMode(mode: OutputMode) {
    playback.stop();
    setOutputMode(mode);
    setCopyStatus("");
    setConversionError("");
  }

  function invalidateResult() {
    playback.stop();
    setResult(null);
    setCopyStatus("");
    setConversionError("");
  }

  function listen(mode: SheetPlaybackMode) {
    if (!filtered || !canListen || (mode === "transpose" && !result)) return;
    if (playback.mode === mode) {
      playback.stop();
      return;
    }
    void playback.play({
      mode,
      scope: playbackScope,
      measures: filtered.measures,
      measureIndex,
      bpm: tempo,
      transposition: mode === "transpose" ? result?.transposition : undefined,
      onMeasureChange: setMeasureIndex,
    });
  }

  async function copyOutput() {
    try {
      await navigator.clipboard.writeText(output);
      setCopyStatus("Đã sao chép bản nhạc.");
    } catch {
      outputRef.current?.select();
      setCopyStatus("Trình duyệt đã chọn nội dung. Nhấn Ctrl+C hoặc ⌘C để sao chép.");
    }
  }

  function openDownload() {
    if (titleName) downloadDialog.current?.showModal();
    else downloadText(output, defaultName);
  }

  function downloadWithName(name: string) {
    downloadDialog.current?.close();
    downloadText(output, name);
  }

  if (!part || !filtered) return <p role="alert" className="text-sm/6 text-danger">Tệp này không chứa phần nhạc để chỉnh sửa.</p>;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6">
      <div className="grid min-w-0 gap-4 lg:gap-6">
        <section className={cardClass} aria-labelledby="sheet-keys">
          <div className="flex items-center gap-2.5 border-b border-border pb-3">
            <SlidersHorizontal size={21} className="shrink-0 text-primary" aria-hidden="true" />
            <h2 id="sheet-keys" className="font-display text-xl lg:text-2xl">Cách xuất nốt</h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5" role="group" aria-labelledby="sheet-keys">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm leading-snug has-checked:border-primary has-checked:bg-accent">
              <input type="radio" name="sheet-output-mode" checked={outputMode === "original"} className="size-4 shrink-0 accent-primary" onChange={() => changeOutputMode("original")} />
              Giữ nguyên tone gốc
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm leading-snug has-checked:border-primary has-checked:bg-accent">
              <input type="radio" name="sheet-output-mode" checked={outputMode === "transpose"} className="size-4 shrink-0 accent-primary" onChange={() => changeOutputMode("transpose")} />
              Đổi tone
            </label>
          </div>
          {outputMode === "transpose" && (
            <div className="grid gap-3 border-t border-border pt-3 lg:gap-4">
              <div className="grid grid-cols-2 gap-2.5">
                <div className={captionClass}>
                  <label htmlFor="sheet-from">Tone gốc</label>
                  <select id="sheet-from" className={selectClass} value={source.tonic} onChange={(event) => {
                    setManual({ ...source, tonic: event.target.value });
                    invalidateResult();
                  }}>
                    <option value="">Chọn tone gốc</option>
                    {keyOptions(source.mode, source.tonic).map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
                  </select>
                </div>
                <div className={captionClass}>
                  <label htmlFor="sheet-mode">Giọng gốc</label>
                  <select id="sheet-mode" className={selectClass} value={source.mode ?? ""} onChange={(event) => {
                    const mode = event.target.value as KeyMode | "";
                    setManual({ ...source, mode: mode || null });
                    invalidateResult();
                  }}>
                    <option value="">Chưa rõ</option>
                    <option value="major">Trưởng</option>
                    <option value="minor">Thứ</option>
                  </select>
                </div>
              </div>
              {manual ? (
                <button type="button" className={`${paperActionClass} justify-self-start`} onClick={() => { setManual(null); invalidateResult(); }}>Tự nhận diện lại tone gốc</button>
              ) : (
                <div className="grid gap-2">
                  <p role="status" className="text-xs/5 text-muted-foreground">
                    {detected?.source === "signature" && source.tonic ? `Tone khai báo trong tệp: ${specificKeyLabel(source.tonic, source.mode)}.`
                      : detected?.source === "detected" && source.tonic ? `Tone nhận diện từ nốt: ${specificKeyLabel(source.tonic, source.mode)}.`
                        : detected?.suggestions.length ? "Chưa đủ chắc chắn để chọn tone gốc. Kiểm tra và chọn một gợi ý."
                          : "Chưa xác định được tone gốc. Hãy chọn tone bạn biết."}
                  </p>
                  {(!source.tonic || !source.mode) && Boolean(detected?.suggestions.length) && (
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Gợi ý tone gốc">
                      {detected?.suggestions.slice(0, 2).map(({ tonic, mode }) => (
                        <button type="button" key={`${tonic}-${mode}`} className={paperActionClass} onClick={() => { setManual({ tonic, mode }); invalidateResult(); }}>
                          {specificKeyLabel(tonic, mode)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5 border-t border-border pt-3">
                <div className={captionClass}>
                  <label htmlFor="sheet-to">Tone đích</label>
                  <select id="sheet-to" className={selectClass} value={destination} onChange={(event) => {
                    setDestination(event.target.value);
                    invalidateResult();
                  }}>
                    <option value="">Chọn tone đích</option>
                    {keyOptions(source.mode, destination).map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
                  </select>
                </div>
                <div className={captionClass}>
                  <label htmlFor="sheet-direction">Hướng dịch nốt</label>
                  <select id="sheet-direction" className={selectClass} value={direction} onChange={(event) => {
                    setDirection(event.target.value as SheetTransposition["direction"]);
                    invalidateResult();
                  }}>
                    <option value="up">Lên cao</option>
                    <option value="down">Xuống thấp</option>
                  </select>
                </div>
              </div>
              <p className="text-xs/5 text-muted-foreground">Tone đích giữ nguyên giọng trưởng hoặc thứ của bản gốc.</p>
              <button type="button" className={`${primaryActionClass} justify-self-start`} disabled={!ready} onClick={() => {
                const next = { from: source.tonic, to: destination, mode: source.mode, direction };
                playback.stop();
                try {
                  setResult({
                    transposition: next,
                    text: { western: createOutput(filtered, "western", next), solfege: createOutput(filtered, "solfege", next) },
                  });
                  setConversionError("");
                } catch (error) {
                  setConversionError(error instanceof Error ? error.message : "Không thể đổi tone các nốt trong phần đang chọn.");
                }
                setCopyStatus("");
              }}>
                Đổi tone <ArrowRight size={17} aria-hidden="true" />
              </button>
              {conversionError && <p role="alert" className="text-sm/6 text-danger">{conversionError}</p>}
            </div>
          )}
        </section>

        <section className={cardClass} aria-labelledby="sheet-result">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h2 id="sheet-result" className="font-display text-xl lg:text-2xl">Kết quả</h2>
            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <label htmlFor="sheet-notation">Tên nốt</label>
              <select id="sheet-notation" className={`${selectClass} w-auto`} value={notation} onChange={(event) => {
                setNotation(event.target.value as SheetNotation);
                setCopyStatus("");
              }}>
                <option value="solfege">Đô–Rê–Mi</option>
                <option value="western">C–D–E</option>
              </select>
            </div>
          </div>
          <label className={captionClass} htmlFor="sheet-song-title">
            Tên bài hát
            <input id="sheet-song-title" className="min-h-11 w-full rounded-lg border border-border bg-background px-2.5 text-sm font-normal text-foreground" value={title} maxLength={MAX_SHEET_TITLE_LENGTH} placeholder="Nhập tên bài hát" onChange={(event) => setTitle(event.target.value)} />
          </label>
          <p role="status" className="text-xs/5 text-muted-foreground">
            {output ? "| phân ô nhịp, [ ] nhóm các nốt vang cùng lúc và — là dấu lặng. Số sau tên nốt chỉ quãng tám."
              : hasEvents ? "Chọn tone gốc và tone đích, rồi bấm Đổi tone để xem các nốt."
                : "Phần đang chọn chưa có nốt hoặc dấu lặng."}
          </p>
          {output && (
            <>
              <textarea ref={outputRef} value={output} readOnly aria-label={outputMode === "original" ? "Các nốt theo tone gốc" : "Các nốt sau khi đổi tone"} rows={Math.min(12, Math.max(4, Math.ceil(filtered.measures.length / 4) + 1))} className="min-h-28 w-full resize-y rounded-lg border border-border bg-background p-3 font-mono text-sm/7" />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={paperActionClass} onClick={() => void copyOutput()}><Clipboard size={16} aria-hidden="true" /> Sao chép</button>
                <button type="button" className={paperActionClass} onClick={openDownload}><Download size={16} aria-hidden="true" /> Tải tệp .txt</button>
              </div>
            </>
          )}
          <p className="text-xs/5 text-muted-foreground empty:hidden" role="status">{copyStatus}</p>
        </section>
      </div>

      <section className={cardClass} aria-labelledby="sheet-review">
        <header className="min-w-0 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <Music2 size={21} className="shrink-0 text-primary" aria-hidden="true" />
            <h2 id="sheet-review" className="font-display text-xl lg:text-2xl">Rà soát nốt gốc</h2>
          </div>
          <p className="mt-1 text-sm/6 text-muted-foreground wrap-anywhere">{fileName}</p>
        </header>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className={captionClass}>
            <label htmlFor="sheet-part">Phần nhạc</label>
            <select id="sheet-part" value={partIndex} className={selectClass} onChange={(event) => {
              setPartIndex(Number(event.target.value));
              setStaff("");
              setVoice("");
              setMeasureIndex(0);
              setManual(null);
              invalidateResult();
            }}>
              {score.parts.map(({ id, name }, index) => <option value={index} key={id}>{name}</option>)}
            </select>
          </div>
          <div className={captionClass}>
            <label htmlFor="sheet-staff">Khuông</label>
            <select id="sheet-staff" className={selectClass} value={staff} disabled={staffs.length <= 1} onChange={(event) => {
              setStaff(event.target.value);
              setVoice("");
              invalidateResult();
            }}>
              <option value="">{staffs.length === 1 ? `Khuông ${staffs[0]}` : "Tất cả khuông"}</option>
              {staffs.length > 1 && staffs.map((item) => <option value={item} key={item}>Khuông {item}</option>)}
            </select>
          </div>
          <div className={captionClass}>
            <label htmlFor="sheet-voice">Bè</label>
            <select id="sheet-voice" className={selectClass} value={voice} disabled={voices.length <= 1} onChange={(event) => {
              setVoice(event.target.value);
              invalidateResult();
            }}>
              <option value="">{voices.length === 1 ? `Bè ${voices[0]}` : "Tất cả bè"}</option>
              {voices.length > 1 && voices.map((item) => <option value={item} key={item}>Bè {item}</option>)}
            </select>
          </div>
        </div>
        <p className="text-xs/5 text-muted-foreground">Chọn một nốt hoặc dấu lặng để sửa trong ô nhịp hiện tại.</p>
        <SheetReview
          key={JSON.stringify([partIndex, staff, voice])}
          measures={filtered.measures}
          measureIndex={measureIndex}
          activeEventIds={playback.activeEventIds}
          playbackControls={(
            <div role="group" aria-label="Nghe thử bản nhạc" className="grid gap-2 rounded-lg border border-border bg-background p-3">
              <div className={captionClass}>
                <label htmlFor="sheet-playback-scope">Phạm vi phát</label>
                <select id="sheet-playback-scope" className={selectClass} value={playbackScope} onChange={(event) => {
                  playback.stop();
                  setPlaybackScope(event.currentTarget.value as SheetPlaybackScope);
                }}>
                  <option value="measure">Ô đang chọn</option>
                  <option value="score">Cả bài</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={paperActionClass} disabled={!canListen} aria-pressed={playback.mode === "original"} onClick={() => listen("original")}>
                  <Play size={16} aria-hidden="true" /> Nghe nốt gốc
                </button>
                <button type="button" className={paperActionClass} disabled={!canListen || !result} aria-pressed={playback.mode === "transpose"} onClick={() => listen("transpose")}>
                  <Play size={16} aria-hidden="true" /> Nghe nốt đã đổi tone
                </button>
                <button type="button" className={paperActionClass} disabled={!playback.mode} onClick={playback.stop}>
                  <Square size={15} aria-hidden="true" /> Dừng
                </button>
              </div>
              <label htmlFor="sheet-playback-bpm" className="text-xs font-semibold text-muted-foreground">Tốc độ phát</label>
              <div className="flex min-h-8 items-center gap-3">
                <input id="sheet-playback-bpm" type="range" min={MIN_PLAYBACK_BPM} max={MAX_PLAYBACK_BPM} value={tempo}
                  aria-valuetext={String(tempo) + " BPM"} className="min-w-0 flex-1 accent-primary"
                  onChange={(event) => {
                    playback.stop();
                    setTempo(event.currentTarget.valueAsNumber);
                  }} />
                <span className="w-16 text-right text-sm tabular-nums">{tempo} BPM</span>
              </div>
              {!result && canListen && <p className="text-xs/5 text-muted-foreground">Bấm Đổi tone để nghe bản đã đổi.</p>}
              {playback.mode && (
                <div className="flex min-h-5 items-baseline justify-between gap-3">
                  <p role="status" className="text-xs/5 text-muted-foreground">
                    {playback.mode === "original" ? "Đang nghe nốt gốc" : "Đang nghe nốt đã đổi tone"}
                  </p>
                  <span className="text-right font-mono text-sm font-semibold">{soundingPitches}</span>
                </div>
              )}
              {playback.error && <p role="alert" className="text-xs/5 text-danger">{playback.error}</p>}
            </div>
          )}
          onMeasure={(index) => {
            playback.stop();
            setMeasureIndex(index);
          }}
          onEdit={(eventId, pitches) => {
            setEdits((previous) => {
              const next = new Map(previous);
              const changedPart = new Map(next.get(partIndex));
              changedPart.set(eventId, pitches);
              next.set(partIndex, changedPart);
              return next;
            });
            invalidateResult();
          }}
        />
      </section>
      <dialog ref={downloadDialog} aria-labelledby="sheet-download-title" className="fixed inset-0 m-auto max-h-[calc(100%-2rem)] w-[min(32rem,calc(100%-2rem))] overflow-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xl backdrop:bg-black/40 lg:p-6">
        <form method="dialog" className="grid gap-4">
          <h2 id="sheet-download-title" className="font-display text-xl">Chọn tên tệp tải xuống</h2>
          <div className="grid gap-3">
            <button type="button" className={primaryActionClass + " justify-start text-left"} onClick={() => downloadWithName(titleName)}>
              <span className="min-w-0">
                <span className="block">Dùng tên bài hát</span>
                <span className="block break-all text-xs font-normal">{titleName}</span>
              </span>
            </button>
            <button type="button" className={paperActionClass + " justify-start text-left"} onClick={() => downloadWithName(defaultName)}>
              <span className="min-w-0">
                <span className="block">Dùng tên mặc định</span>
                <span className="block break-all text-xs font-normal">{defaultName}</span>
              </span>
            </button>
          </div>
          <button type="submit" className={paperActionClass + " justify-self-end"}>Hủy</button>
        </form>
      </dialog>
    </div>
  );
}
