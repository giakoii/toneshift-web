"use client";

import { Share2 } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import SongSharingActions from "@/components/library/SongSharingActions";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { isFirebaseConfigured } from "@/lib/firebase-client";
import { createShare } from "@/lib/shared-songs";
import { getLibrarySong, MAX_SONG_TITLE_LENGTH, saveLibrarySong } from "@/lib/song-library";
import { toast } from "@/store/toastStore";
import { useConverterDraftApi } from "./ConverterDraftProvider";
import { draftSignature, suggestTitle } from "./converterHistory";
import { reusableShare, type SavedShare } from "./savedShare";
import { paperActionClass, primaryActionClass } from "./workbenchStyles";

/** Saves the current draft to the library, then creates its share link. */
export default function ShareSongButton({ disabled }: { disabled: boolean }) {
  const { firebaseUser, user, status } = useAuth();
  const draftStore = useConverterDraftApi();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  // Sharing an unchanged draft again must not save a second copy.
  const lastSaved = useRef<SavedShare | null>(null);
  const [checking, setChecking] = useState(false);
  const [title, setTitle] = useState("");
  const [shared, setShared] = useState<{ uid: string; songId: string } | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function open() {
    const draft = draftStore.getState();
    setTitle(suggestTitle(draft.inputText));
    setShared(null);
    setError("");
    setChecking(true);
    dialog.current?.showModal();
    const reused = await reusableShare(lastSaved.current, draftSignature(draft), firebaseUser?.uid, getLibrarySong);
    if (!reused) lastSaved.current = null;
    setShared(reused);
    setChecking(false);
  }

  async function share(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firebaseUser || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError("");
    const { uid } = firebaseUser;
    const draft = draftStore.getState();
    try {
      const { id } = await saveLibrarySong(uid, title, draft);
      lastSaved.current = { key: draftSignature(draft), uid, songId: id };
      try {
        await createShare(uid, id);
      } catch {
        // The panel below offers to create the link again for the saved song.
        toast.error("Đã lưu bài nhưng chưa tạo được liên kết. Vui lòng thử lại.");
      }
      setShared(lastSaved.current);
    } catch {
      setError("Không thể lưu bài. Kiểm tra tên, nội dung rồi thử lại.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  if (!isFirebaseConfigured()) return null;

  return (
    <>
      <button type="button" onClick={open} disabled={disabled || status === "loading"} className={paperActionClass}>
        <Share2 aria-hidden="true" className="size-[18px] shrink-0" />
        Chia sẻ
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="converter-share-title"
        onCancel={(event) => { if (pending.current) event.preventDefault(); }}
        className="fixed inset-0 m-auto w-[min(90vw,28rem)] rounded-xl border border-border bg-card p-6 text-foreground backdrop:bg-scrim/35"
      >
        <h2 id="converter-share-title" className="font-display text-2xl font-bold">Chia sẻ cảm âm</h2>
        {!firebaseUser ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {user
              ? "Hãy đăng xuất tài khoản cũ rồi đăng nhập bằng Firebase để chia sẻ."
              : "Đăng nhập rồi quay lại công cụ đổi tone để tạo link chia sẻ."}
          </p>
        ) : checking ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">Đang kiểm tra…</p>
        ) : shared ? (
          <div className="mt-4">
            <SongSharingActions uid={shared.uid} songId={shared.songId} />
          </div>
        ) : (
          <form onSubmit={share} className="mt-4 space-y-4" aria-busy={saving}>
            <p className="text-sm text-muted-foreground">Bài được lưu vào thư viện rồi tạo link xem.</p>
            <Input label="Tên bài" name="share-song-title" value={title} required maxLength={MAX_SONG_TITLE_LENGTH}
              onChange={(event) => setTitle(event.target.value)} disabled={saving} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end">
              <Button type="submit" isLoading={saving}>Lưu và tạo link</Button>
            </div>
          </form>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={() => dialog.current?.close()}>Đóng</Button>
          {!firebaseUser && !user && <Link className={primaryActionClass} href="/login">Đăng nhập</Link>}
        </div>
      </dialog>
    </>
  );
}
