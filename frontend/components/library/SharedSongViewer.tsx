"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import SyntaxHighlighter from "@/components/converter/SyntaxHighlighter";
import PrintDocument from "@/components/print/PrintDocument";
import Button from "@/components/ui/Button";
import { CHROMATIC_SCALE } from "@/constants/musical-keys";
import { formatKeyLabel } from "@/lib/key-spelling";
import { getSharedSong, type SharedSong } from "@/lib/shared-songs";
import { parseTokens, transposeParsedTokens } from "@/lib/transpose";
import { toast } from "@/store/toastStore";

export default function SharedSongViewer({ code }: { code: string }) {
  const [state, setState] = useState<SharedSong | "missing" | "error">();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getSharedSong(code).then(
      (song) => { if (active) setState(song ?? "missing"); },
      (error: unknown) => {
        if (active) {
          const unavailable = typeof error === "object" && error !== null && "code" in error && error.code === "permission-denied";
          setState(unavailable ? "missing" : "error");
        }
      },
    );
    return () => { active = false; };
  }, [code, attempt]);

  if (!state) return <p role="status">Đang tải bài được chia sẻ…</p>;
  if (state === "missing") return <h1 className="font-display text-2xl font-bold">Liên kết không còn khả dụng</h1>;
  if (state === "error") {
    return (
      <div className="space-y-3">
        <p role="alert">Không thể tải bài. Vui lòng thử lại.</p>
        <Button type="button" onClick={() => { setState(undefined); setAttempt((n) => n + 1); }}>Thử lại</Button>
      </div>
    );
  }
  return <SharedContent song={state} />;
}

function SharedContent({ song }: { song: SharedSong }) {
  const { firebaseUser } = useAuth();
  const { title, inputText, fromKey, fromMode } = song;
  // Temporary, on this screen only: the shared snapshot is never written back.
  const [toKey, setToKey] = useState(song.toKey);
  const tokens = useMemo(() => transposeParsedTokens(parseTokens(inputText), fromKey, toKey, fromMode), [inputText, fromKey, toKey, fromMode]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(tokens.map((token) => token.value).join(""));
      toast.success("Đã sao chép cảm âm");
    } catch {
      toast.error("Không thể sao chép tự động. Bạn có thể chọn và sao chép nội dung.");
    }
  }

  return (
    <article className="space-y-5">
      <header className="space-y-2">
        <h1 className="wrap-anywhere font-display text-3xl font-bold">{title}</h1>
        <p className="font-mono text-sm text-muted-foreground">
          {formatKeyLabel(fromKey, fromMode)} → {formatKeyLabel(toKey, fromMode)}
        </p>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-2 text-sm">
          Đổi tone tạm thời
          <select
            value={toKey}
            onChange={(event) => setToKey(event.target.value)}
            className="min-h-11 cursor-pointer rounded-lg border border-border bg-background px-2 font-mono text-foreground focus-visible:outline-2 focus-visible:outline-primary"
          >
            {CHROMATIC_SCALE.map((key) => (
              <option key={key} value={key}>{formatKeyLabel(key, fromMode)}</option>
            ))}
          </select>
        </label>
        {toKey !== song.toKey && (
          <Button type="button" variant="outline" onClick={() => setToKey(song.toKey)}>Về tone được chia sẻ</Button>
        )}
        <Button type="button" variant="outline" onClick={copy}>Sao chép cảm âm</Button>
        <Button type="button" variant="outline" onClick={() => window.print()}>In hoặc lưu PDF</Button>
        {firebaseUser?.uid === song.ownerUid && <Button href={`/library/${song.songId}`}>Sửa bài trong thư viện</Button>}
      </div>
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <SyntaxHighlighter tokens={tokens} />
      </div>
      <Link href="/converter" className="inline-block rounded text-sm font-semibold text-primary hover:underline">
        Đổi tone một bài khác
      </Link>
      <PrintDocument title={title} toneLabel={formatKeyLabel(toKey, fromMode)} tokens={tokens} />
    </article>
  );
}
