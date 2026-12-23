"use client";

import { CircleAlert, ClipboardPaste, FileMusic, FileUp, LoaderCircle } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { paperActionClass, primaryActionClass } from "@/components/converter/workbenchStyles";
import { matchesScanContent, MAX_SCAN_BYTES, MAX_SHEET_FILE_BYTES, readScanMeter, readScanMeterScope, readScanTitle, SCAN_METER_HEADER, SCAN_METER_SCOPE_HEADER, SCAN_TITLE_HEADER, scanContentType } from "@/lib/sheet/files";
import type { SheetScore } from "@/lib/sheet/types";
import type { ParserReply } from "./sheetReader.worker";
import SheetWorkspace from "./SheetWorkspace";

const accept = ".musicxml,.mxl,.xml,.png,.jpg,.jpeg,.pdf";
const musicXmlExtension = /\.(?:musicxml|mxl|xml)$/i;
const mebibyte = 1024 * 1024;
const pasteShortcut = "Ctrl+V (Windows) hoặc ⌘+V (Mac)";

type ImportJob = { name: string; stage: "validating" | "reading" | "recognizing" };
type Scan = { file: File; selection: number; contentType: NonNullable<ReturnType<typeof scanContentType>> };
type ImportFailure = { message: string; retryScan?: boolean };

const stageLabels: Record<ImportJob["stage"], string> = {
  validating: "Đang kiểm tra định dạng",
  reading: "Đang đọc MusicXML",
  recognizing: "Đang nhận dạng bản scan",
};

function clipboardImageType(file: File) {
  if (file.type) return file.type.startsWith("image/") ? file.type : null;
  const type = scanContentType(file.name);
  return type?.startsWith("image/") ? type : null;
}

function supportsPastedImage(type: string): type is "image/png" | "image/jpeg" {
  return type === "image/png" || type === "image/jpeg";
}

async function getRecognitionError(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
    ? body.error
    : "Không nhận dạng được bản scan. Thử lại với ảnh rõ nét hơn hoặc tải tệp MusicXML.";
  return response.status === 503 ? `${message} Bạn có thể xuất MusicXML bằng Audiveris rồi tải tệp đó lên.` : message;
}

function readSheetInWorker(bytes: ArrayBuffer, signal: AbortSignal) {
  const worker = new Worker(new URL("./sheetReader.worker.ts", import.meta.url), { type: "module" });
  return new Promise<SheetScore>((resolve, reject) => {
    function cleanup() {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }

    worker.onmessage = ({ data }: MessageEvent<ParserReply>) => {
      cleanup();
      if ("score" in data) resolve(data.score);
      else reject(new Error(data.error));
    };
    worker.onerror = () => {
      cleanup();
      reject(new Error("Không thể đọc MusicXML trong trình duyệt. Hãy tải lại trang và thử lại."));
    };
    signal.addEventListener("abort", cancel, { once: true });
    worker.postMessage(bytes, [bytes]);
  });
}

function ScanPreview({ scan, label }: { scan: Scan; label: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [url]);

  return (
    <details className="rounded-lg border border-border bg-background px-3" onToggle={(event) => {
      if (event.currentTarget.open && !url) setUrl(URL.createObjectURL(new Blob([scan.file], { type: scan.contentType })));
    }}>
      <summary className="min-h-11 cursor-pointer content-center rounded-md py-2 text-sm font-semibold wrap-anywhere">{label} · {scan.file.name}</summary>
      {url && (
        <div className="grid gap-2 pb-3">
          {scan.contentType !== "application/pdf" && (
            // The image is an ephemeral URL to the selected local file.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={`Bản scan ${scan.file.name}`} className="max-h-[65vh] max-w-full rounded-md object-contain object-left" />
          )}
          <a href={url} target="_blank" rel="noreferrer" className={`${paperActionClass} justify-self-start`}>
            Mở {scan.contentType === "application/pdf" ? "PDF" : "ảnh"} ở thẻ mới
          </a>
        </div>
      )}
    </details>
  );
}

export default function SheetImporter() {
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const clipboardRead = useRef<AbortController | null>(null);
  const scanSelection = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingClipboard, setIsReadingClipboard] = useState(false);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState<Scan | null>(null);
  const [imported, setImported] = useState<{ score: SheetScore; name: string; revision: number; scan?: Scan; titleSuggestion: string } | null>(null);

  useEffect(() => {
    return () => {
      active.current?.abort();
      clipboardRead.current?.abort();
    };
  }, []);

  function showClipboardError(message: string) {
    setStatus("");
    setFailure({ message });
  }

  function importPastedImage(image: Blob, type: string) {
    if (!supportsPastedImage(type)) {
      showClipboardError("Ảnh dán cần ở định dạng PNG hoặc JPEG.");
      return;
    }

    const extension = type === "image/png" ? "png" : "jpg";
    void importFile(new File([image], `anh-ban-nhac-da-dan.${extension}`, { type }));
  }

  const handlePagePaste = useEffectEvent((event: ClipboardEvent) => {
    const { clipboardData, target } = event;
    if (!clipboardData || event.defaultPrevented || active.current || clipboardRead.current) return;
    if (target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input, textarea, select"))) return;

    const files = [...clipboardData.files];
    const candidates = files.length ? files : [...clipboardData.items].flatMap((item) => {
      const file = item.kind === "file" ? item.getAsFile() : null;
      return file ? [file] : [];
    });
    const images = candidates.flatMap((file) => {
      const type = clipboardImageType(file);
      return type ? [{ file, type }] : [];
    });
    if (images.length === 0) return;
    event.preventDefault();
    if (images.length > 1) {
      showClipboardError("Chỉ dán một ảnh bản nhạc mỗi lần.");
      return;
    }
    importPastedImage(images[0].file, images[0].type);
  });

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      handlePagePaste(event);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  async function readClipboard() {
    if (active.current || clipboardRead.current) return;
    const clipboard = navigator.clipboard;
    if (!clipboard?.read) {
      showClipboardError(`Hãy dùng ${pasteShortcut} ngay trên trang để dán ảnh.`);
      return;
    }
    const controller = new AbortController();
    clipboardRead.current = controller;
    setIsReadingClipboard(true);
    try {
      const items = await clipboard.read();
      if (controller.signal.aborted || active.current) return;
      const images = items.flatMap((item) => {
        const type = item.types.find(supportsPastedImage) ?? item.types.find((value) => value.startsWith("image/"));
        return type ? [{ item, type }] : [];
      });
      if (images.length !== 1) {
        showClipboardError(images.length ? "Chỉ dán một ảnh bản nhạc mỗi lần." : "Hãy sao chép một ảnh bản nhạc rồi dán lại.");
        return;
      }
      const { item, type } = images[0];
      if (!supportsPastedImage(type)) {
        showClipboardError("Ảnh dán cần ở định dạng PNG hoặc JPEG.");
        return;
      }
      const image = await item.getType(type);
      if (!controller.signal.aborted && !active.current) importPastedImage(image, type);
    } catch {
      if (!controller.signal.aborted && !active.current) {
        showClipboardError(`Không đọc được bảng tạm. Hãy dùng ${pasteShortcut} ngay trên trang.`);
      }
    } finally {
      clipboardRead.current = null;
      if (!controller.signal.aborted) setIsReadingClipboard(false);
    }
  }

  async function importFile(file: File, existingScan?: Scan) {
    if (active.current) return;
    setFailure(null);
    setStatus("");
    if (!existingScan) setAttempt(null);

    const contentType = scanContentType(file.name);
    if (!musicXmlExtension.test(file.name) && !contentType) {
      setFailure({ message: "Chọn một tệp MusicXML (.musicxml, .mxl, .xml), ảnh PNG/JPEG hoặc PDF." });
      return;
    }

    const sizeLimit = contentType ? MAX_SCAN_BYTES : MAX_SHEET_FILE_BYTES;
    if (file.size === 0 || file.size > sizeLimit) {
      setFailure({ message: file.size === 0 ? "Tệp trống. Chọn một tệp có nội dung."
        : `Tệp ${contentType ? "ảnh hoặc PDF" : "MusicXML"} phải nhỏ hơn hoặc bằng ${sizeLimit / mebibyte} MiB.` });
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setJob({ name: file.name, stage: contentType ? "validating" : "reading" });
    let scan = existingScan;

    try {
      let bytes: ArrayBuffer;
      let titleSuggestion = "";
      let scanMeter: ReturnType<typeof readScanMeter>;
      let scanMeterScope: ReturnType<typeof readScanMeterScope>;
      if (contentType) {
        if (!scan) {
          const header = await file.slice(0, 8).arrayBuffer();
          if (active.current !== controller) return;
          if (!matchesScanContent(header, contentType)) throw new Error("Nội dung tệp không khớp định dạng PDF, PNG hoặc JPEG đã chọn.");
          scan = { file, contentType, selection: ++scanSelection.current };
          setAttempt(scan);
        }
        setJob({ name: file.name, stage: "recognizing" });
        let response: Response;
        try {
          response = await fetch("/api/sheet/recognize", {
            method: "POST",
            body: file,
            headers: { "Content-Type": contentType },
            signal: controller.signal,
          });
        } catch {
          throw new Error("Không kết nối được với dịch vụ nhận dạng. Hãy thử lại hoặc tải tệp MusicXML.");
        }
        if (!response.ok) throw new Error(await getRecognitionError(response));
        titleSuggestion = readScanTitle(response.headers.get(SCAN_TITLE_HEADER));
        scanMeter = readScanMeter(response.headers.get(SCAN_METER_HEADER));
        scanMeterScope = readScanMeterScope(response.headers.get(SCAN_METER_SCOPE_HEADER)) ??
          (contentType === "application/pdf" ? "page1" : "image");
        bytes = await response.arrayBuffer();
        if (active.current === controller) setJob({ name: file.name, stage: "reading" });
      } else {
        bytes = await file.arrayBuffer();
      }
      if (active.current !== controller) return;

      const parsed = await readSheetInWorker(bytes, controller.signal);
      const score = scan ? { ...parsed, recognizedFromScan: true, ...(scanMeter && { scanMeter, scanMeterScope }) } : parsed;
      if (active.current !== controller) return;
      if (!contentType) titleSuggestion = score.title;
      setImported((previous) => ({ score, name: file.name, revision: (previous?.revision ?? 0) + 1, scan, titleSuggestion }));
      setAttempt(null);
      setStatus(`Đã nhập ${file.name}.`);
    } catch (error) {
      if (active.current !== controller) return;
      setFailure({ message: error instanceof Error ? error.message : "Không đọc được tệp. Chọn tệp khác và thử lại.", retryScan: Boolean(scan) });
    } finally {
      if (active.current === controller) {
        setJob(null);
        active.current = null;
      }
    }
  }

  function cancelImport() {
    active.current?.abort();
    active.current = null;
    setJob(null);
    setStatus("Đã hủy nhập tệp.");
  }

  return (
    <div className="grid gap-5 lg:gap-6">
      <section aria-labelledby="sheet-upload" className="rounded-xl border border-border bg-card p-4 lg:p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <FileMusic size={21} className="text-primary" aria-hidden="true" />
          <h2 id="sheet-upload" className="font-display text-xl lg:text-2xl">Tệp bản nhạc</h2>
        </div>
        <div
          className={`grid justify-items-center gap-2 rounded-lg border border-dashed px-4 py-5 text-center sm:py-7 ${isDragging ? "border-primary bg-accent/40" : "bg-background"}`}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = active.current || clipboardRead.current ? "none" : "copy";
            if (event.dataTransfer.dropEffect === "copy") setIsDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            if (active.current || clipboardRead.current) return;
            const files = event.dataTransfer.files;
            if (files.length > 1) {
              setStatus("");
              setFailure({ message: "Chọn hoặc thả mỗi lần một tệp bản nhạc." });
              return;
            }
            if (files[0]) void importFile(files[0]);
          }}
        >
          <input
            ref={picker}
            type="file"
            accept={accept}
            className="hidden"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void importFile(file);
            }}
          />
          <p className="text-sm font-semibold">Kéo thả tệp hoặc dán ảnh bản nhạc</p>
          <p id="sheet-formats" className="max-w-md text-xs/5 text-muted-foreground">
            MusicXML (.musicxml, .mxl, .xml) tối đa {MAX_SHEET_FILE_BYTES / mebibyte} MiB. Ảnh PNG/JPEG hoặc PDF tối đa {MAX_SCAN_BYTES / mebibyte} MiB.
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <button type="button" className={primaryActionClass} aria-describedby="sheet-formats" disabled={Boolean(job) || isReadingClipboard} onClick={() => picker.current?.click()}>
              <FileUp size={17} aria-hidden="true" /> Chọn tệp
            </button>
            <button type="button" className={paperActionClass} aria-describedby="sheet-paste-help" disabled={Boolean(job) || isReadingClipboard} onClick={readClipboard}>
              <ClipboardPaste size={17} aria-hidden="true" /> {isReadingClipboard ? "Đang lấy ảnh…" : "Dán ảnh"}
            </button>
          </div>
          <p id="sheet-paste-help" className="text-xs/5 text-muted-foreground">Bạn cũng có thể dùng {pasteShortcut} ngay trên trang.</p>
        </div>
        <p className="mt-3 text-xs/5 text-muted-foreground">
          MusicXML được đọc ngay trong trình duyệt. Ảnh và PDF được gửi đến dịch vụ nhận dạng. Hãy kiểm tra lại các nốt nhận dạng từ bản scan.
        </p>
        <div role="status" className="text-sm/6 empty:hidden">
          {job ? (
            <p className="mt-2 flex items-start gap-2 text-muted-foreground">
              <LoaderCircle size={18} className="mt-1 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
              <span className="min-w-0 wrap-anywhere">
                {stageLabels[job.stage]} · {job.name}
              </span>
            </p>
          ) : status && <p className="mt-2 wrap-anywhere text-muted-foreground">{status}</p>}
        </div>
        {job && <button type="button" className={`${paperActionClass} mt-2`} onClick={cancelImport}>Hủy nhập</button>}
        {failure && (
          <div className="mt-3 grid gap-2">
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-danger/25 bg-background p-3 text-sm/6 text-danger">
              <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" /> <span>{failure.message}</span>
            </p>
            {attempt && failure.retryScan && <button type="button" className={`${paperActionClass} justify-self-start`} onClick={() => void importFile(attempt.file, attempt)}>Thử lại bản scan</button>}
          </div>
        )}
        {attempt && <div className="mt-3"><ScanPreview key={attempt.selection} scan={attempt} label="Xem bản scan đang nhập hoặc vừa thử" /></div>}
      </section>
      {imported && (
        <div className="grid gap-3" key={imported.revision}>
          {imported.scan && <ScanPreview scan={imported.scan} label="Xem bản scan của bản nhạc đã nhập" />}
          <SheetWorkspace score={imported.score} fileName={imported.name} titleSuggestion={imported.titleSuggestion} />
        </div>
      )}
    </div>
  );
}
