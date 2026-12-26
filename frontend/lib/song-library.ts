import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Timestamp,
} from "firebase/firestore/lite";
import { getFirebaseApp } from "@/lib/firebase-client";
import { MAX_INPUT_LENGTH, type ConverterDraft } from "@/store/converterStore";

const PAGE_SIZE = 20;
export const MAX_SONG_TITLE_LENGTH = 120;

interface LibrarySongRecord extends ConverterDraft {
  title: string;
  revision: string;
  updatedAt: Timestamp;
}

export type LibrarySongTarget = { id: string; title: string; revision: string };
export type LibrarySong = LibrarySongTarget & ConverterDraft;
export type LibrarySongSummary = Pick<LibrarySong, "id" | "title" | "fromKey" | "toKey" | "fromMode"> & { updatedAt: Date };
export type LibraryCursor = QueryDocumentSnapshot<DocumentData>;

export class LibrarySongConflict extends Error {}

function songsCollection(uid: string) {
  return collection(getFirestore(getFirebaseApp()), "profiles", uid, "songs");
}

export async function listLibrarySongs(uid: string, cursor?: LibraryCursor) {
  const ordered = query(songsCollection(uid), orderBy("updatedAt", "desc"), limit(PAGE_SIZE + 1));
  const { docs } = await getDocs(cursor ? query(ordered, startAfter(cursor)) : ordered);
  const page = docs.slice(0, PAGE_SIZE);
  const songs: LibrarySongSummary[] = page.map((snapshot) => {
    const { title, fromKey, toKey, fromMode, updatedAt } = snapshot.data() as LibrarySongRecord;
    return { id: snapshot.id, title, fromKey, toKey, fromMode, updatedAt: updatedAt.toDate() };
  });
  return { songs, nextCursor: docs.length > PAGE_SIZE ? page.at(-1) : undefined };
}

/** Contents of every saved song, used to skip duplicates when importing. */
export async function listLibraryDrafts(uid: string): Promise<ConverterDraft[]> {
  // Pages of PAGE_SIZE + 1 stay within the list limit in firestore.rules.
  const ordered = query(songsCollection(uid), orderBy("updatedAt", "desc"), limit(PAGE_SIZE + 1));
  const drafts: ConverterDraft[] = [];
  let cursor: LibraryCursor | undefined;
  do {
    const { docs } = await getDocs(cursor ? query(ordered, startAfter(cursor)) : ordered);
    drafts.push(...docs.map((snapshot) => snapshot.data() as LibrarySongRecord));
    cursor = docs.length > PAGE_SIZE ? docs.at(-1) : undefined;
  } while (cursor);
  return drafts;
}

export async function getLibrarySong(uid: string, id: string): Promise<LibrarySong | null> {
  const snapshot = await getDoc(doc(songsCollection(uid), id));
  if (!snapshot.exists()) return null;
  const { title, inputText, fromKey, toKey, fromMode, autoSource, revision } = snapshot.data() as LibrarySongRecord;
  return { id, title, inputText, fromKey, toKey, fromMode, autoSource, revision };
}

export async function saveLibrarySong(
  uid: string,
  title: string,
  { inputText, fromKey, toKey, fromMode, autoSource }: ConverterDraft,
  target?: LibrarySongTarget,
): Promise<LibrarySongTarget> {
  const name = title.trim();
  if (!name || name.length > MAX_SONG_TITLE_LENGTH) throw new Error("Tên bài không hợp lệ");
  if (!inputText.trim() || inputText.length > MAX_INPUT_LENGTH) throw new Error("Nội dung bài không hợp lệ");

  const collection = songsCollection(uid);
  const ref = target ? doc(collection, target.id) : doc(collection);
  const revision = crypto.randomUUID();
  const fields = { title: name, inputText, fromKey, toKey, fromMode, autoSource, revision, updatedAt: serverTimestamp() };
  if (target) {
    await runTransaction(ref.firestore, async (transaction) => {
      const current = await transaction.get(ref);
      if (current.data()?.revision !== target.revision) throw new LibrarySongConflict();
      transaction.update(ref, fields);
    });
  } else {
    await setDoc(ref, { ...fields, createdAt: serverTimestamp() });
  }
  return { id: ref.id, title: name, revision };
}

export async function deleteLibrarySong(uid: string, id: string): Promise<void> {
  try {
    await removeSong(uid, id, true);
  } catch (error) {
    // Rules deployed before hidden posts were protected only delete a song together with its post.
    if ((error as { code?: string }).code !== "permission-denied") throw error;
    await removeSong(uid, id, false);
  }
}

async function removeSong(uid: string, id: string, keepHiddenPost: boolean): Promise<void> {
  const song = doc(songsCollection(uid), id);
  const db = song.firestore;
  const pointer = doc(db, "profiles", uid, "sharing", id);
  const community = doc(db, "communityPosts", `${uid}_${id}`);
  await runTransaction(db, async (transaction) => {
    const [share, post] = await Promise.all([transaction.get(pointer), transaction.get(community)]);
    if (share.exists()) {
      transaction.delete(doc(db, "sharedLinks", share.data().code));
      transaction.delete(pointer);
    }
    // A hidden post stays, so the owner cannot submit it again.
    if (post.exists() && !(keepHiddenPost && post.data().status === "hidden")) transaction.delete(community);
    transaction.delete(song);
  });
}
