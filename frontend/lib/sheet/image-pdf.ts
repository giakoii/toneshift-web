import { PDFDocument } from "pdf-lib";
import { matchesScanContent, sheetImageType } from "./files";

const MAX_IMAGE_EDGE = 2600;
const A4_LONG_EDGE_POINTS = 841.89;

async function drawImageFile(file: File, canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const type = sheetImageType(file.name);
  if (!type || !matchesScanContent(await file.slice(0, 8).arrayBuffer(), type)) {
    throw new Error(`Ảnh ${file.name} không đúng định dạng PNG hoặc JPEG.`);
  }

  const source = new Image();
  const url = URL.createObjectURL(file);
  try {
    source.src = url;
    await source.decode().catch(() => {
      throw new Error(`Không đọc được ảnh ${file.name}. Hãy thử mở lại hoặc thay ảnh khác.`);
    });
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(source.naturalWidth, source.naturalHeight));
    canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function createSheetImagePdf(files: readonly File[], signal: AbortSignal) {
  const pdf = await PDFDocument.create();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Trình duyệt không thể tạo PDF từ ảnh.");

  for (const file of files) {
    signal.throwIfAborted();
    await drawImageFile(file, canvas, context);
    signal.throwIfAborted();
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error(`Không thể đưa ảnh ${file.name} vào PDF.`)), "image/jpeg", 0.94);
    });
    signal.throwIfAborted();
    const image = await pdf.embedJpg(await jpeg.arrayBuffer());
    const { width, height } = image.scale(A4_LONG_EDGE_POINTS / Math.max(image.width, image.height));
    const page = pdf.addPage([width, height]);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }

  const bytes = Uint8Array.from(await pdf.save());
  signal.throwIfAborted();
  return new File([bytes], "ban-nhac-nhieu-trang.pdf", { type: "application/pdf" });
}
