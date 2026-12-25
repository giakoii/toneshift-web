interface PrintHeaderProps {
  title?: string;
  toneLabel: string;
}

export default function PrintHeader({ title, toneLabel }: PrintHeaderProps) {
  return (
    <header className="mb-4 border-b border-black pb-2">
      {title && <h1 className="wrap-anywhere text-xl font-bold">{title}</h1>}
      <p className="flex justify-between gap-4 text-sm">
        <span>Tone: {toneLabel}</span>
        <span>{new Date().toLocaleDateString("vi-VN")}</span>
      </p>
    </header>
  );
}
