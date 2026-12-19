"use client";

import { splitTokensByLine } from "@/lib/token-lines";
import { isTablatureLine, type Token } from "@/lib/transpose";
import { Fragment, useMemo } from "react";

interface SyntaxHighlighterProps {
  tokens: Token[];
}

export default function SyntaxHighlighter({ tokens }: SyntaxHighlighterProps) {
  const lines = useMemo(() => splitTokensByLine(tokens), [tokens]);

  if (tokens.length === 0) {
    return <p className="text-[13px] leading-5 text-muted-foreground">Chưa có nội dung.</p>;
  }

  return (
    <pre className="whitespace-pre-wrap wrap-break-word font-mono text-[13px] leading-5 lg:text-[15px] lg:leading-6">
      {lines.map((lineTokens, lineIndex) => {
        const hasNotes = lineTokens.some((token) => token.type === "note");
        const isTab = !hasNotes && isTablatureLine(lineTokens.map((token) => token.value).join(""));
        return (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && "\n"}
            <span className={hasNotes || isTab ? undefined : "font-sans"}>
              {lineTokens.map((token, tokenIndex) => (
                <span key={tokenIndex} className={token.type === "note" ? "font-bold text-primary" : undefined}>
                  {token.value}
                </span>
              ))}
            </span>
          </Fragment>
        );
      })}
    </pre>
  );
}
