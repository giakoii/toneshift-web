import { useMemo } from "react";
import { groupStanzas } from "@/lib/token-lines";
import type { Token } from "@/lib/transpose";
import PrintHeader from "./PrintHeader";

interface PrintDocumentProps {
  title?: string;
  toneLabel: string;
  tokens: Token[];
}

/** Invisible on screen; on paper it is the only thing printed (see `.print-area` in globals.css). */
export default function PrintDocument({ title, toneLabel, tokens }: PrintDocumentProps) {
  const stanzas = useMemo(() => groupStanzas(tokens), [tokens]);
  if (!stanzas.length) return null;

  return (
    <div className="print-area hidden print:block">
      <PrintHeader title={title} toneLabel={toneLabel} />
      {stanzas.map((blocks, stanzaIndex) => (
        <div key={stanzaIndex} className="mb-4 break-inside-avoid">
          {blocks.map((lines, blockIndex) => (
            <div key={blockIndex} className="break-inside-avoid">
              {lines.map((line, lineIndex) => (
                <p key={lineIndex} className="whitespace-pre-wrap wrap-anywhere font-mono text-[11pt] leading-snug">
                  {line.map((token, tokenIndex) => token.type === "note"
                    ? <b key={tokenIndex}>{token.value}</b>
                    : token.value)}
                </p>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
