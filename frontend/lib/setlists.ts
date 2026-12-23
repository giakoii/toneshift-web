import {
  collection,
  deleteDoc,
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

export const MAX_SETLIST_NAME_LENGTH = 120;
export const MAX_SETLIST_SONGS = 30;
const SETLIST_PAGE_SIZE = 20;
const GENERATED_ID_PATTERN = /^[A-Za-z0-9_-]{20}$/;

interface SetlistRecord {
  name: string;
  songIds: string[];
  revision: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type SetlistCursor = QueryDocumentSnapshot<DocumentData>;

export interface SetlistSummary {
  id: string;
  name: string;
  songIds: string[];
  revision: string;
  createdAt: Date;
  updatedAt: Date;
}

export type Setlist = SetlistSummary;
export type SetlistTarget = Pick<Setlist, "id" | "revision">;

export class SetlistConflict extends Error {
  constructor() {
    super("Setlist đã được cập nhật ở nơi khác. Hãy tải lại trước khi lưu.");
    this.name = "SetlistConflict";
  }
}

function setlistsCollection(uid: string) {
  return collection(getFirestore(getFirebaseApp()), "profiles", uid, "setlists");
}

function normaliseSongIds(songIds: string[]) {
  const distinct = [...new Set(songIds)];
  if (distinct.length > MAX_SETLIST_SONGS) throw new Error("Setlist chỉ được có tối đa 30 bài hát");
  if (distinct.some((id) => !GENERATED_ID_PATTERN.test(id))) {
    throw new Error("Mã bài hát không hợp lệ");
  }
  return distinct;
}

function validateName(name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_SETLIST_NAME_LENGTH) {
    throw new Error("Tên setlist phải có từ 1 đến 120 ký tự");
  }
  return trimmed;
}

function mapSetlist(snapshot: QueryDocumentSnapshot<DocumentData> | Awaited<ReturnType<typeof getDoc>>) {
  const data = snapshot.data() as Partial<SetlistRecord> | undefined;
  if (!data || typeof data.name !== "string" || !Array.isArray(data.songIds) || typeof data.revision !== "string") {
    throw new Error("Dữ liệu setlist không hợp lệ");
  }
  if (data.songIds.some((id) => typeof id !== "string")) throw new Error("Dữ liệu bài hát trong setlist không hợp lệ");
  const createdAt = data.createdAt?.toDate?.() ?? new Date(0);
  const updatedAt = data.updatedAt?.toDate?.() ?? createdAt;
  return {
    id: snapshot.id,
    name: data.name,
    songIds: normaliseSongIds(data.songIds),
    revision: data.revision,
    createdAt,
    updatedAt,
  } satisfies Setlist;
}

export async function listSetlists(uid: string, cursor?: SetlistCursor) {
  // Fetch one extra document to determine whether another page exists. The owner
  // list is intentionally capped at 21 reads per request.
  const ordered = query(setlistsCollection(uid), orderBy("updatedAt", "desc"), limit(SETLIST_PAGE_SIZE + 1));
  const { docs } = await getDocs(cursor ? query(ordered, startAfter(cursor)) : ordered);
  const page = docs.slice(0, SETLIST_PAGE_SIZE);
  return {
    setlists: page.map(mapSetlist),
    nextCursor: docs.length > SETLIST_PAGE_SIZE ? page.at(-1) : undefined,
  };
}

export async function getSetlist(uid: string, id: string): Promise<Setlist | null> {
  if (!GENERATED_ID_PATTERN.test(id)) return null;
  const snapshot = await getDoc(doc(setlistsCollection(uid), id));
  return snapshot.exists() ? mapSetlist(snapshot) : null;
}

export async function saveSetlist(
  uid: string,
  name: string,
  songIds: string[],
  target?: SetlistTarget,
): Promise<SetlistTarget & { name: string; songIds: string[] }> {
  const trimmedName = validateName(name);
  const normalisedSongIds = normaliseSongIds(songIds);
  if (target && !GENERATED_ID_PATTERN.test(target.id)) throw new Error("Mã setlist không hợp lệ");
  const setlists = setlistsCollection(uid);
  const ref = target ? doc(setlists, target.id) : doc(setlists);
  const revision = crypto.randomUUID();
  const fields = {
    name: trimmedName,
    songIds: normalisedSongIds,
    revision,
    updatedAt: serverTimestamp(),
  };

  if (target) {
    await runTransaction(ref.firestore, async (transaction) => {
      const current = await transaction.get(ref);
      if (!current.exists() || current.data()?.revision !== target.revision) throw new SetlistConflict();
      // update() deliberately leaves createdAt untouched.
      transaction.update(ref, fields);
    });
  } else {
    await setDoc(ref, { ...fields, createdAt: serverTimestamp() });
  }
  return { id: ref.id, name: trimmedName, songIds: normalisedSongIds, revision };
}

export async function deleteSetlist(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(setlistsCollection(uid), id));
}

export function isGeneratedSetlistId(value: string) {
  return GENERATED_ID_PATTERN.test(value);
}
