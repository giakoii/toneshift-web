import {
  addDoc,
  average,
  collection,
  count,
  deleteDoc,
  doc,
  getAggregate,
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
  updateDoc,
  where,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type Timestamp,
} from "firebase/firestore/lite";
import { getFirebaseApp } from "@/lib/firebase-client";
import type { KeyMode } from "@/lib/key-spelling";
import { MAX_INPUT_LENGTH, type ConverterDraft } from "@/store/converterStore";

export const COMMUNITY_PAGE_SIZE = 20;
export const COMMUNITY_PAGE_LIMIT = COMMUNITY_PAGE_SIZE + 1;
export const MAX_COMMENT_LENGTH = 2000;
export const MAX_REPORT_REASON_LENGTH = 500;

export type CommunityStatus = "pending" | "published" | "rejected" | "hidden" | "withdrawn";
export type CommunityPostPageCursor = QueryDocumentSnapshot<DocumentData>;
export type CommunityCommentPageCursor = QueryDocumentSnapshot<DocumentData>;

export interface CommunityPost {
  id: string;
  ownerUid: string;
  songId: string;
  title: string;
  inputText: string;
  fromKey: string;
  toKey: string;
  fromMode: KeyMode | null;
  autoSource: boolean;
  sourceRevision: string;
  status: CommunityStatus;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CommunityComment {
  id: string;
  authorUid: string;
  body: string;
  createdAt: Date | null;
}

export interface CommunityRating {
  uid: string;
  score: number;
  updatedAt: Date | null;
}

export interface CommunityRatingSummary {
  average: number;
  count: number;
}

export type CommunityReportStatus = "open" | "resolved";

export interface CommunityReport {
  id: string;
  postId: string;
  reporterUid: string;
  reason: string;
  status: CommunityReportStatus;
  createdAt: Date | null;
  updatedAt: Date | null;
}

type CommunityPostRecord = Omit<CommunityPost, "id" | "createdAt" | "updatedAt"> & {
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
};

function firestore() {
  return getFirestore(getFirebaseApp());
}

function postsCollection() {
  return collection(firestore(), "communityPosts");
}

function postRef(postId: string) {
  return doc(postsCollection(), postId);
}

function commentsCollection(postId: string) {
  return collection(postRef(postId), "comments");
}

function ratingsCollection(postId: string) {
  return collection(postRef(postId), "ratings");
}

function asDate(value: unknown): Date | null {
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return value.toDate() as Date;
  }
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number") {
    const result = new Date(value);
    return Number.isNaN(result.valueOf()) ? null : result;
  }
  return null;
}

function mapPost(snapshot: QueryDocumentSnapshot<DocumentData> | { id: string; data: () => DocumentData }): CommunityPost {
  const data = snapshot.data() as CommunityPostRecord;
  return {
    id: snapshot.id,
    ownerUid: data.ownerUid,
    songId: data.songId,
    title: data.title,
    inputText: data.inputText,
    fromKey: data.fromKey,
    toKey: data.toKey,
    fromMode: data.fromMode ?? null,
    autoSource: Boolean(data.autoSource),
    sourceRevision: data.sourceRevision,
    status: data.status,
    createdAt: asDate(data.createdAt),
    updatedAt: asDate(data.updatedAt),
  };
}

function mapComment(snapshot: QueryDocumentSnapshot<DocumentData>): CommunityComment {
  const data = snapshot.data() as { authorUid: string; body: string; createdAt?: unknown };
  return { id: snapshot.id, authorUid: data.authorUid, body: data.body, createdAt: asDate(data.createdAt) };
}

function mapReport(snapshot: QueryDocumentSnapshot<DocumentData>): CommunityReport {
  const data = snapshot.data() as Omit<CommunityReport, "id" | "createdAt" | "updatedAt"> & {
    createdAt?: unknown;
    updatedAt?: unknown;
  };
  return {
    id: snapshot.id,
    postId: data.postId,
    reporterUid: data.reporterUid,
    reason: data.reason,
    status: data.status,
    createdAt: asDate(data.createdAt),
    updatedAt: asDate(data.updatedAt),
  };
}

function pageLimit(pageSize = COMMUNITY_PAGE_SIZE) {
  return Math.min(Math.max(1, Math.floor(pageSize)), COMMUNITY_PAGE_SIZE);
}

/** Return the owner’s current community snapshot, or null when no snapshot exists. */
export async function getOwnCommunityPost(uid: string, songId: string): Promise<CommunityPost | null> {
  const snapshot = await getDoc(postRef(`${uid}_${songId}`));
  if (!snapshot.exists() || snapshot.data().ownerUid !== uid) return null;
  return mapPost(snapshot);
}

/**
 * Copy the canonical private song into a pending community snapshot.
 * A pending/published/hidden snapshot is deliberately left untouched; rejected and
 * withdrawn snapshots can be submitted again with a fresh source revision.
 */
export async function submitCommunityPost(uid: string, songId: string): Promise<CommunityPost> {
  const db = firestore();
  const songRef = doc(db, "profiles", uid, "songs", songId);
  const communityRef = doc(db, "communityPosts", `${uid}_${songId}`);

  await runTransaction(db, async (transaction) => {
    const [songSnapshot, currentSnapshot] = await Promise.all([
      transaction.get(songRef),
      transaction.get(communityRef),
    ]);
    if (!songSnapshot.exists()) throw new Error("Không tìm thấy bài hát trong thư viện.");

    const current = currentSnapshot.data() as Partial<CommunityPostRecord> | undefined;
    if (currentSnapshot.exists() && current?.ownerUid !== uid) throw new Error("Bài chia sẻ không thuộc tài khoản này.");
    if (currentSnapshot.exists() && current?.status && !["withdrawn", "rejected"].includes(current.status)) {
      return;
    }

    const song = songSnapshot.data() as Partial<ConverterDraft> & {
      title?: string;
      revision?: string;
    };
    const title = typeof song.title === "string" ? song.title.trim() : "";
    const inputText = typeof song.inputText === "string" ? song.inputText : "";
    const sourceRevision = typeof song.revision === "string" ? song.revision : "";
    if (!title || !inputText || inputText.length > MAX_INPUT_LENGTH || !sourceRevision) {
      throw new Error("Bài hát trong thư viện chưa có dữ liệu hợp lệ.");
    }

    const draft = {
      ownerUid: uid,
      songId,
      title,
      inputText,
      fromKey: song.fromKey ?? "C",
      toKey: song.toKey ?? "G",
      fromMode: song.fromMode ?? null,
      autoSource: Boolean(song.autoSource),
      sourceRevision,
      status: "pending" as const,
      updatedAt: serverTimestamp(),
    };
    if (currentSnapshot.exists()) {
      // Preserve createdAt and any immutable snapshot metadata on a resubmission.
      transaction.set(communityRef, draft, { merge: true });
    } else {
      transaction.set(communityRef, { ...draft, createdAt: serverTimestamp() });
    }
  });

  const submitted = await getDoc(communityRef);
  if (!submitted.exists()) throw new Error("Không thể đọc lại bản chia sẻ.");
  return mapPost(submitted);
}

/** Withdraw an existing post without changing its saved song snapshot. */
export async function withdrawCommunityPost(uid: string, songId: string): Promise<void> {
  const ref = postRef(`${uid}_${songId}`);
  await updateDoc(ref, { status: "withdrawn", updatedAt: serverTimestamp() });
}

export async function getCommunityPost(postId: string): Promise<CommunityPost | null> {
  const snapshot = await getDoc(postRef(postId));
  return snapshot.exists() ? mapPost(snapshot) : null;
}

export async function getPublishedCommunityPost(postId: string): Promise<CommunityPost | null> {
  try {
    const post = await getCommunityPost(postId);
    return post?.status === "published" ? post : null;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "permission-denied") return null;
    throw error;
  }
}

async function listPosts(constraints: QueryConstraint[], cursor?: CommunityPostPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  const size = pageLimit(pageSize);
  const base = query(postsCollection(), ...constraints, orderBy("updatedAt", "desc"), limit(size + 1));
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, size);
  return { posts: page.map(mapPost), nextCursor: snapshot.docs.length > size ? page.at(-1) : undefined };
}

export function listPublishedCommunityPosts(cursor?: CommunityPostPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  return listPosts([where("status", "==", "published")], cursor, pageSize);
}

export function listCommunityPostsByStatus(status: CommunityStatus, cursor?: CommunityPostPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  return listPosts([where("status", "==", status)], cursor, pageSize);
}

export async function listCommunityComments(postId: string, cursor?: CommunityCommentPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  const size = pageLimit(pageSize);
  const base = query(commentsCollection(postId), orderBy("createdAt", "desc"), limit(size + 1));
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, size);
  return { comments: page.map(mapComment), nextCursor: snapshot.docs.length > size ? page.at(-1) : undefined };
}

export async function addCommunityComment(uid: string, postId: string, body: string): Promise<CommunityComment> {
  const content = body.trim();
  if (!content || content.length > MAX_COMMENT_LENGTH) throw new Error("Bình luận phải có từ 1 đến 2.000 ký tự.");
  const post = await getPublishedCommunityPost(postId);
  if (!post) throw new Error("Bài hát không còn được công khai.");
  const created = await addDoc(commentsCollection(postId), { authorUid: uid, body: content, createdAt: serverTimestamp() });
  const snapshot = await getDoc(created);
  return mapComment(snapshot as QueryDocumentSnapshot<DocumentData>);
}

export async function deleteCommunityComment(postId: string, commentId: string): Promise<void> {
  await deleteDoc(doc(commentsCollection(postId), commentId));
}

export async function getCommunityRating(postId: string, uid: string): Promise<CommunityRating | null> {
  const snapshot = await getDoc(doc(ratingsCollection(postId), uid));
  if (!snapshot.exists()) return null;
  const data = snapshot.data() as { score: number; updatedAt?: unknown };
  return { uid, score: Number(data.score), updatedAt: asDate(data.updatedAt) };
}

/** Uses Firestore’s server-side aggregate query so the client never has to average all ratings. */
export async function getCommunityRatingSummary(postId: string): Promise<CommunityRatingSummary> {
  // Do not cap this query: the aggregate must represent every rating, not only
  // the first 1,000 documents. Firestore performs the aggregation server-side.
  const ratings = query(ratingsCollection(postId));
  const aggregate = await getAggregate(ratings, { averageScore: average("score"), total: count() });
  const data = aggregate.data();
  return { average: Number(data.averageScore ?? 0), count: Number(data.total ?? 0) };
}

export async function saveCommunityRating(uid: string, postId: string, score: number): Promise<void> {
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error("Điểm đánh giá phải từ 1 đến 5.");
  const post = await getPublishedCommunityPost(postId);
  if (!post) throw new Error("Bài hát không còn được công khai.");
  if (post.ownerUid === uid) throw new Error("Bạn không thể tự đánh giá bài hát của mình.");
  await setDoc(doc(ratingsCollection(postId), uid), { score, updatedAt: serverTimestamp() });
}

export async function deleteCommunityRating(uid: string, postId: string): Promise<void> {
  await deleteDoc(doc(ratingsCollection(postId), uid));
}

export async function reportCommunityPost(uid: string, postId: string, reason: string): Promise<void> {
  const content = reason.trim();
  if (!content || content.length > MAX_REPORT_REASON_LENGTH) throw new Error("Lý do báo cáo phải có từ 1 đến 500 ký tự.");
  const post = await getPublishedCommunityPost(postId);
  if (!post) throw new Error("Bài hát không còn được công khai.");
  if (post.ownerUid === uid) throw new Error("Bạn không thể báo cáo bài hát của mình.");
  const reportRef = doc(firestore(), "communityReports", `${postId}_${uid}`);
  try {
    await setDoc(reportRef, {
      postId,
      reporterUid: uid,
      reason: content,
      status: "open" as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "permission-denied") {
      const current = await getDoc(reportRef).catch(() => null);
      if (current?.exists()) throw new Error("Bạn đã báo cáo bài hát này.");
    }
    throw error;
  }
}

export async function listOpenCommunityReports(cursor?: CommunityPostPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  const size = pageLimit(pageSize);
  const base = query(
    collection(firestore(), "communityReports"),
    where("status", "==", "open"),
    orderBy("updatedAt", "desc"),
    limit(size + 1),
  );
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, size);
  return { reports: page.map(mapReport), nextCursor: snapshot.docs.length > size ? page.at(-1) : undefined };
}

export async function resolveCommunityReport(reportId: string): Promise<void> {
  await updateDoc(doc(firestore(), "communityReports", reportId), { status: "resolved", updatedAt: serverTimestamp() });
}

export async function moderateCommunityPost(postId: string, status: Extract<CommunityStatus, "published" | "rejected" | "hidden">): Promise<void> {
  await updateDoc(postRef(postId), { status, updatedAt: serverTimestamp() });
}

export async function isCommunityModerator(uid: string): Promise<boolean> {
  const snapshot = await getDoc(doc(firestore(), "communityModerators", uid));
  return snapshot.exists();
}
