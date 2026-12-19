"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { SAMPLE_CHART } from "@/constants/sample-chart";
import { formatKeyLabel } from "@/lib/key-spelling";
import { parseTokens, transposeParsedTokens } from "@/lib/transpose";
import { useConverterStore } from "@/store/converterStore";
import PerformanceMode from "./PerformanceMode";

const exampleTokens = transposeParsedTokens(parseTokens(SAMPLE_CHART), "C", "G", "major");

export default function PerformanceReader() {
  const router = useRouter();
  const output = useConverterStore((state) => state.outputText);
  const outputTokens = useConverterStore((state) => state.outputTokens);
  const toKey = useConverterStore((state) => state.toKey);
  const mode = useConverterStore((state) => state.fromMode);
  const close = useCallback(() => router.replace("/converter"), [router]);

  return (
    <div className="min-h-dvh bg-[#171815]">
      <PerformanceMode
        title={output ? "Bản cảm âm của bạn" : "Chiều Mưa Qua Phố · Bản mẫu"}
        tokens={output ? outputTokens : exampleTokens}
        toneLabel={output ? formatKeyLabel(toKey, mode) : formatKeyLabel("G", "major")}
        onClose={close}
      />
    </div>
  );
}
