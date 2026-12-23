import { doc, getDoc, getFirestore, runTransaction, serverTimestamp } from "firebase/firestore/lite";
import { getFirebaseApp } from "@/lib/firebase-client";
import type { LibrarySong } from "@/lib/song-library";

export type SharedSong = Omit<LibrarySong, "id" | "revision"> & {
  ownerUid: string;
  songId: string;
  sourceRevision: string;
};

function sharesDb() {
  return getFirestore(getFirebaseApp());
}

export async function getShareCode(uid: string, songId: string): Promise<string | null> {
  const pointer = await getDoc(doc(sharesDb(), "profiles", uid, "sharing", songId));
  return pointer.exists() ? pointer.data().code : null;
}

export async function createShare(uid: string, songId: string): Promise<string> {
  const db = sharesDb();
  const pointer = doc(db, "profiles", uid, "sharing", songId);
  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(pointer);
    if (existing.exists()) return existing.data().code as string;

    const source = await transaction.get(doc(db, "profiles", uid, "songs", songId));
    if (!source.exists()) throw new Error("Bài không còn trong thư viện");
    const { title, inputText, fromKey, toKey, fromMode, autoSource, revision } = source.data() as LibrarySong;
    const code = crypto.randomUUID().replaceAll("-", "");
    const snapshot: SharedSong = { ownerUid: uid, songId, title, inputText, fromKey, toKey, fromMode, autoSource, sourceRevision: revision };
    transaction.set(doc(db, "sharedLinks", code), { ...snapshot, createdAt: serverTimestamp() });
    transaction.set(pointer, { code, createdAt: serverTimestamp() });
    return code;
  });
}

export async function revokeShare(uid: string, songId: string, code: string): Promise<void> {
  const db = sharesDb();
  const pointer = doc(db, "profiles", uid, "sharing", songId);
  await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(pointer);
    if (!existing.exists()) return;
    if (existing.data().code !== code) throw new Error("Liên kết đã thay đổi");
    transaction.delete(doc(db, "sharedLinks", code));
    transaction.delete(pointer);
  });
}

export async function getSharedSong(code: string): Promise<SharedSong | null> {
  const result = await getDoc(doc(sharesDb(), "sharedLinks", code));
  return result.exists() ? result.data() as SharedSong : null;
}
