import { ArrowDown, ArrowUp, Download, FileMusic, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { paperActionClass, primaryActionClass } from "@/components/converter/workbenchStyles";

export type SheetImagePage = { id: number; file: File };

function PagePreview({ file }: { file: File }) {
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (preview.current) preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // The preview uses a temporary URL for a local file.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={preview} alt="" loading="lazy" className="h-16 w-12 shrink-0 rounded bg-muted object-contain dark:bg-white" />;
}

export default function SheetImagePages({ pages, busy, onMove, onRemove, onCreate }: {
  pages: SheetImagePage[];
  busy: boolean;
  onMove: (index: number, offset: -1 | 1) => void;
  onRemove: (id: number) => void;
  onCreate: (recognize: boolean) => void;
}) {
  return (
    <section aria-labelledby="sheet-image-pages" className="mt-3 grid gap-3 rounded-lg border border-border bg-background p-3 sm:p-4">
      <div>
        <h3 id="sheet-image-pages" className="text-sm font-semibold">Thứ tự trang</h3>
        <p className="text-xs/5 text-muted-foreground">Dùng nút lên hoặc xuống để sắp xếp trước khi tạo PDF.</p>
      </div>
      <ol className="grid gap-2">
        {pages.map(({ id, file }, index) => (
          <li key={id} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2 sm:flex-nowrap sm:gap-3">
            <PagePreview file={file} />
            <div className="min-w-24 flex-1 break-all">
              <p className="text-sm font-semibold">Trang {index + 1}</p>
              <p className="text-xs text-muted-foreground">{file.name}</p>
            </div>
            <div className="flex gap-1">
              <button type="button" aria-label={`Đưa trang ${index + 1} lên`} title="Đưa trang lên" className={paperActionClass}
                disabled={busy || index === 0} onClick={() => onMove(index, -1)}>
                <ArrowUp size={16} aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Đưa trang ${index + 1} xuống`} title="Đưa trang xuống" className={paperActionClass}
                disabled={busy || index === pages.length - 1} onClick={() => onMove(index, 1)}>
                <ArrowDown size={16} aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Xóa trang ${index + 1}`} title="Xóa trang" className={paperActionClass}
                disabled={busy} onClick={() => onRemove(id)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryActionClass} disabled={busy} onClick={() => onCreate(true)}>
          <FileMusic size={16} aria-hidden="true" /> Nhận dạng các trang
        </button>
        <button type="button" className={paperActionClass} disabled={busy} onClick={() => onCreate(false)}>
          <Download size={16} aria-hidden="true" /> Tải PDF
        </button>
      </div>
    </section>
  );
}
