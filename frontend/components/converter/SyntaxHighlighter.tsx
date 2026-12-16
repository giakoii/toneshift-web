"use client";

import { isTablatureLine, parseTokens, type Token } from "@/lib/transpose";
import { Fragment, useMemo } from "react";

interface SyntaxHighlighterProps {
  text: string;
}

export default function SyntaxHighlighter({ text }: SyntaxHighlighterProps) {
  const lines = useMemo(() => splitTokensByLine(parseTokens(text)), [text]);

  if (!text) {
    return <p className="text-[13px] leading-5 text-muted-foreground">Chưa có nội dung.</p>;
  }

  return (
    <pre className="whitespace-pre-wrap wrap-break-word font-mono text-[13px] leading-5 lg:text-[15px] lg:leading-6">
      {lines.map((tokens, lineIndex) => {
        const hasNotes = tokens.some((token) => token.type === "note");
        const isTab = !hasNotes && isTablatureLine(tokens.map((token) => token.value).join(""));
        return (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && "\n"}
            <span className={hasNotes || isTab ? undefined : "font-sans"}>
              {tokens.map((token, tokenIndex) => (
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

function splitTokensByLine(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];

  for (const token of tokens) {
    if (token.type === "text" && token.value.includes("\n")) {
      token.value.split("\n").forEach((part, index) => {
        if (index > 0) lines.push([]);
        if (part) lines[lines.length - 1].push({ type: "text", value: part });
      });
    } else {
      lines[lines.length - 1].push(token);
    }
  }

  return lines;
}
