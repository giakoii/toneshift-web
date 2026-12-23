"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ConverterDraftProvider } from "@/components/converter/ConverterDraftProvider";
import ConverterPanel from "@/components/converter/ConverterPanel";
import SongPublicationActions from "@/components/library/SongPublicationActions";
import SongSharingActions from "@/components/library/SongSharingActions";
import Button from "@/components/ui/Button";
import { isFirebaseConfigured } from "@/lib/firebase-client";
import { getLibrarySong, type LibrarySong, type LibrarySongTarget } from "@/lib/song-library";

export default function LibrarySongEditor({ id }: { id: string }) {
  const { user, firebaseUser, status } = useAuth();
  return (
    <div className="space-y-4">
      <Link href="/library" className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-primary hover:underline">
        ← Thư viện cá nhân
      </Link>
      {status === "loading" ? (
        <p role="status">Đang tải tài khoản…</p>
      ) : firebaseUser ? (
        <SongLoader key={`${firebaseUser.uid}/${id}`} uid={firebaseUser.uid} id={id} />
      ) : !isFirebaseConfigured() ? (
        <p role="status">Thư viện chưa được cấu hình cho môi trường này.</p>
      ) : user ? (
        <p>Hãy đăng xuất tài khoản cũ rồi đăng nhập bằng Firebase để mở bài đã lưu.</p>
      ) : (
        <Link href="/login" className="font-semibold text-primary hover:underline">Đăng nhập để mở bài đã lưu</Link>
      )}
    </div>
  );
}

function SongLoader({ uid, id }: { uid: string; id: string }) {
  const [song, setSong] = useState<LibrarySong | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getLibrarySong(uid, id).then(
      (value) => { if (active) setSong(value); },
      () => { if (active) setError(true); },
    );
    return () => { active = false; };
  }, [uid, id, attempt]);

  if (error) {
    return (
      <div className="space-y-3">
        <p role="alert">Không thể mở bài. Vui lòng thử lại.</p>
        <Button type="button" variant="outline" onClick={() => {
          setError(false);
          setAttempt((value) => value + 1);
        }}>Thử lại</Button>
      </div>
    );
  }
  if (song === undefined) return <p role="status">Đang mở bài…</p>;
  if (song === null) return <p role="status">Không tìm thấy bài trong thư viện của bạn.</p>;
  return <LoadedSong song={song} uid={uid} />;
}

function LoadedSong({ song, uid }: { song: LibrarySong; uid: string }) {
  const [target, setTarget] = useState<LibrarySongTarget>(song);
  return (
    <ConverterDraftProvider draft={song}>
      <ConverterPanel savedSong={target} onSavedSong={setTarget} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <SongSharingActions uid={uid} songId={song.id} />
        <SongPublicationActions uid={uid} songId={song.id} />
      </div>
    </ConverterDraftProvider>
  );
}
