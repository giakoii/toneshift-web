"use client";

import { BookmarkPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { useConverterDraftApi } from "@/components/converter/ConverterDraftProvider";
import { paperActionClass, primaryActionClass } from "@/components/converter/workbenchStyles";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { isFirebaseConfigured } from "@/lib/firebase-client";
import {
  LibrarySongConflict,
  MAX_SONG_TITLE_LENGTH,
  saveLibrarySong,
  type LibrarySongTarget,
} from "@/lib/song-library";
import { MAX_INPUT_LENGTH } from "@/store/converterStore";
import { toast } from "@/store/toastStore";

interface SaveLibrarySongButtonProps {
  canSave: boolean;
  target?: LibrarySongTarget;
  onSaved?: (target: LibrarySongTarget) => void;
}

export default function SaveLibrarySongButton({ canSave, target, onSaved }: SaveLibrarySongButtonProps) {
  const { firebaseUser, user, status } = useAuth();
  const draftStore = useConverterDraftApi();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function open() {
    setTitle(target?.title ?? "");
    setError("");
    dialog.current?.showModal();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!firebaseUser || pending.current) return;
    const name = title.trim();
    if (!name || name.length > MAX_SONG_TITLE_LENGTH) {
      setError(`Nhập tên bài từ 1 đến ${MAX_SONG_TITLE_LENGTH} ký tự.`);
      return;
    }
    const draft = draftStore.getState();
    if (!draft.inputText.trim() || draft.inputText.length > MAX_INPUT_LENGTH) {
      setError("Nhập nội dung hợp lệ trước khi lưu.");
      return;
    }

    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const saved = await saveLibrarySong(firebaseUser.uid, name, draft, target);
      if (!dialog.current?.open) return;
      dialog.current.close();
      toast.success("Đã lưu bài vào thư viện");
      if (target) onSaved?.(saved);
      else router.push(`/library/${saved.id}`);
    } catch (problem) {
      setError(problem instanceof LibrarySongConflict
        ? "Bài đã được sửa hoặc xóa ở nơi khác. Hãy sao chép phần đang chỉnh rồi mở lại bài từ thư viện."
        : "Không thể lưu bài. Vui lòng thử lại.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  if (!isFirebaseConfigured()) return null;

  return (
    <>
      <button
        type="button"
        onClick={open}
        disabled={!canSave || status === "loading"}
        className={paperActionClass}
      >
        <BookmarkPlus aria-hidden="true" className="size-[18px]" />
        {target ? "Lưu thay đổi" : "Lưu vào thư viện"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="library-save-title"
        onCancel={(event) => { if (pending.current) event.preventDefault(); }}
        className="fixed inset-0 m-auto w-[min(90vw,26rem)] rounded-xl border border-border bg-card p-6 text-foreground backdrop:bg-foreground/35"
      >
        <h2 id="library-save-title" className="font-display text-2xl font-bold">
          {target ? "Cập nhật bài đã lưu" : "Lưu vào thư viện"}
        </h2>
        {firebaseUser ? (
          <form onSubmit={save} className="mt-4 space-y-4" aria-busy={saving}>
            <Input label="Tên bài" name="library-song-title" value={title} required maxLength={MAX_SONG_TITLE_LENGTH}
              onChange={(event) => setTitle(event.target.value)} disabled={saving} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => dialog.current?.close()}>Hủy</Button>
              <Button type="submit" isLoading={saving}>Lưu bài</Button>
            </div>
          </form>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              {user
                ? "Hãy đăng xuất tài khoản cũ rồi đăng nhập bằng Firebase để dùng thư viện."
                : "Đăng nhập rồi quay lại công cụ đổi tone để lưu bài."}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Đóng</Button>
              {!user && <Link className={primaryActionClass} href="/login">Đăng nhập</Link>}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
