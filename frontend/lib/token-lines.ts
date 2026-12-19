import type { Token } from "@/lib/transpose";

/** Splits a flat token list into lines, matching `text.split(/\r?\n/)`. */
export function splitTokensByLine(tokens: Token[]): Token[][] {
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

  // A "\r" directly before a line break belongs to the break, not to the line.
  for (const line of lines.slice(0, -1)) {
    const last = line.at(-1);
    if (last?.type === "text" && last.value.endsWith("\r")) {
      const value = last.value.slice(0, -1);
      if (value) line[line.length - 1] = { type: "text", value };
      else line.pop();
    }
  }

  return lines;
}
