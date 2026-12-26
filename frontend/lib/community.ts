import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  documentId,
  getCount,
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
  type DocumentReference,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type Timestamp,
} from "firebase/firestore/lite";
import { getAuth } from "firebase/auth";
import { getFirebaseApp } from "@/lib/firebase-client";
import type { KeyMode } from "@/lib/key-spelling";
import { MAX_INPUT_LENGTH, type ConverterDraft } from "@/store/converterStore";

export const COMMUNITY_PAGE_SIZE = 20;
export const COMMUNITY_PAGE_LIMIT = COMMUNITY_PAGE_SIZE + 1;
export const MAX_COMMENT_LENGTH = 2000;
export const MAX_REPORT_REASON_LENGTH = 500;
/** Likes are counted only up to this; the rules reject a larger or missing limit. */
export const MAX_LIKE_COUNT = 1000;
/** Same bound for the per-star rating counts. */
export const MAX_RATING_COUNT = 1000;
/** Title/key search only looks at this many of the most recently updated published posts. */
export const COMMUNITY_SEARCH_LIMIT = 500;
const SEARCH_BATCH_SIZE = 100;
const BLOCKED_MESSAGE = "Tài khoản của bạn đã bị chặn tương tác trong cộng đồng.";

export type CommunitySort = "newest" | "top";
/** Canonical sharp keys, as stored on posts. */
export const COMMUNITY_KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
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
  /** 0 for posts whose totals have not been computed yet. */
  ratingAverage: number;
  ratingCount: number;
}

export interface CommunityComment {
  id: string;
  authorUid: string;
  body: string;
  createdAt: Date | null;
  /** Missing on comments written before names were stored. */
  authorName: string | null;
  editedAt: Date | null;
  deleted: boolean;
}

/** A top-level comment, or one of its replies when replyId is set. */
export interface CommentTarget {
  commentId: string;
  replyId?: string;
}

export interface BlockedUser {
  id: string;
  name: string | null;
  blockedBy: string;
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
  /** Number of ratings for 1 to 5 stars, in that order. */
  distribution: number[];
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
  /** Set only for comment and reply reports. */
  commentId?: string;
  replyId?: string;
  /** The reported text as it read when the report was sent. */
  commentBody?: string;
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
    ratingAverage: data.ratingAverage ?? 0,
    ratingCount: data.ratingCount ?? 0,
  };
}

function mapComment(snapshot: { id: string; data: () => DocumentData | undefined }): CommunityComment {
  const data = snapshot.data() as DocumentData;
  return {
    id: snapshot.id,
    authorUid: data.authorUid,
    authorName: data.authorName ?? null,
    body: data.body,
    createdAt: asDate(data.createdAt),
    editedAt: asDate(data.editedAt),
    deleted: data.deleted === true,
  };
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
    commentId: data.commentId,
    replyId: data.replyId,
    commentBody: data.commentBody,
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

  if (await isUserBlocked(uid)) throw new Error(BLOCKED_MESSAGE);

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
      transaction.set(communityRef, { ...draft, createdAt: serverTimestamp(), ratingSum: 0, ratingCount: 0, ratingAverage: 0 });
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

async function listPosts(
  constraints: QueryConstraint[],
  cursor?: CommunityPostPageCursor,
  pageSize = COMMUNITY_PAGE_SIZE,
  sort: CommunitySort = "newest",
) {
  const size = pageLimit(pageSize);
  const order = sort === "top"
    ? [orderBy("ratingAverage", "desc"), orderBy("ratingCount", "desc")]
    : [orderBy("updatedAt", "desc")];
  const base = query(postsCollection(), ...constraints, ...order, limit(size + 1));
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, size);
  return { posts: page.map(mapPost), nextCursor: snapshot.docs.length > size ? page.at(-1) : undefined };
}

/** "top" omits posts that have no rating totals yet (see recomputeRatingTotals). */
export function listPublishedCommunityPosts(cursor?: CommunityPostPageCursor, sort: CommunitySort = "newest") {
  return listPosts([where("status", "==", "published")], cursor, COMMUNITY_PAGE_SIZE, sort);
}

export function listCommunityPostsByStatus(status: CommunityStatus, cursor?: CommunityPostPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  return listPosts([where("status", "==", status)], cursor, pageSize);
}

function commentRef(postId: string, { commentId, replyId }: CommentTarget) {
  const comment = doc(commentsCollection(postId), commentId);
  return replyId ? doc(comment, "replies", replyId) : comment;
}

function repliesCollection(postId: string, commentId: string) {
  return collection(commentRef(postId, { commentId }), "replies");
}

export async function listCommunityComments(postId: string, cursor?: CommunityCommentPageCursor, pageSize = COMMUNITY_PAGE_SIZE) {
  const size = pageLimit(pageSize);
  const base = query(commentsCollection(postId), orderBy("createdAt", "desc"), limit(size + 1));
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, size);
  return { comments: page.map(mapComment), nextCursor: snapshot.docs.length > size ? page.at(-1) : undefined };
}

/** Replies read oldest first. */
export async function listCommunityReplies(postId: string, commentId: string, cursor?: CommunityCommentPageCursor) {
  const base = query(repliesCollection(postId, commentId), orderBy("createdAt", "asc"), limit(COMMUNITY_PAGE_LIMIT));
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, COMMUNITY_PAGE_SIZE);
  return { replies: page.map(mapComment), nextCursor: snapshot.docs.length > COMMUNITY_PAGE_SIZE ? page.at(-1) : undefined };
}

export async function getCommunityComment(postId: string, target: CommentTarget): Promise<CommunityComment | null> {
  const snapshot = await getDoc(commentRef(postId, target));
  return snapshot.exists() ? mapComment(snapshot) : null;
}

/** The stored name must equal the profile or sign-in name, because the rules compare them exactly. */
async function commentAuthorName(uid: string): Promise<string | undefined> {
  const profile = await getDoc(doc(firestore(), "profiles", uid));
  let name: unknown = profile.data()?.displayName;
  if (!name) name = (await getAuth(getFirebaseApp()).currentUser?.getIdTokenResult())?.claims.name;
  return typeof name === "string" && name.trim() && name.length <= 100 ? name : undefined;
}

function commentContent(body: string) {
  const content = body.trim();
  if (!content || content.length > MAX_COMMENT_LENGTH) throw new Error("Bình luận phải có từ 1 đến 2.000 ký tự.");
  return content;
}

/** Turn a rules rejection into a clear message when the account is blocked. */
async function explainBlocked<T>(uid: string, write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (await isUserBlocked(uid).catch(() => false)) throw new Error(BLOCKED_MESSAGE);
    throw error;
  }
}

/** Add a comment, or a reply when parentId is set. */
export async function addCommunityComment(uid: string, postId: string, body: string, parentId?: string): Promise<CommunityComment> {
  const content = commentContent(body);
  const post = await getPublishedCommunityPost(postId);
  if (!post) throw new Error("Bài hát không còn được công khai.");
  const authorName = await commentAuthorName(uid);
  const target = parentId ? repliesCollection(postId, parentId) : commentsCollection(postId);
  const created = await explainBlocked(uid, addDoc(target, {
    authorUid: uid,
    ...(authorName ? { authorName } : {}),
    body: content,
    createdAt: serverTimestamp(),
  }));
  return mapComment(await getDoc(created));
}

export async function editCommunityComment(uid: string, postId: string, target: CommentTarget, body: string): Promise<string> {
  const content = commentContent(body);
  await explainBlocked(uid, updateDoc(commentRef(postId, target), { body: content, editedAt: serverTimestamp() }));
  return content;
}

/**
 * A top-level comment is replaced by a tombstone so its replies stay reachable;
 * a reply has no children and is removed.
 */
export async function deleteCommunityComment(postId: string, target: CommentTarget): Promise<void> {
  const ref = commentRef(postId, target);
  if (target.replyId) return deleteDoc(ref);
  const snapshot = await getDoc(ref);
  if (!snapshot.exists()) return;
  const { authorUid, createdAt } = snapshot.data();
  await setDoc(ref, { authorUid, createdAt, body: "", deleted: true });
}

export async function getCommentLikes(postId: string, target: CommentTarget, uid: string | null) {
  const likes = collection(commentRef(postId, target), "likes");
  // One extra, so the caller can tell that there are more than MAX_LIKE_COUNT.
  const [total, mine] = await Promise.all([getCount(query(likes, limit(MAX_LIKE_COUNT + 1))), uid ? getDoc(doc(likes, uid)) : null]);
  return { count: total.data().count, liked: Boolean(mine?.exists()) };
}

export async function setCommentLike(uid: string, postId: string, target: CommentTarget, liked: boolean): Promise<void> {
  const ref = doc(commentRef(postId, target), "likes", uid);
  if (!liked) return deleteDoc(ref);
  await explainBlocked(uid, setDoc(ref, { createdAt: serverTimestamp() }));
}

export async function getCommunityRating(postId: string, uid: string): Promise<CommunityRating | null> {
  const snapshot = await getDoc(doc(ratingsCollection(postId), uid));
  if (!snapshot.exists()) return null;
  const data = snapshot.data() as { score: number; updatedAt?: unknown };
  return { uid, score: Number(data.score), updatedAt: asDate(data.updatedAt) };
}

export function summarizeRatings(distribution: number[]): CommunityRatingSummary {
  const total = distribution.reduce((sum, value) => sum + value, 0);
  const points = distribution.reduce((sum, value, index) => sum + value * (index + 1), 0);
  return { average: total ? points / total : 0, count: total, distribution };
}

/**
 * One server-side count per star, so ratings are never downloaded. The rules require a
 * limit from everyone but moderators, who pass bounded = false for an exact recount.
 */
export async function getCommunityRatingSummary(postId: string, bounded = true): Promise<CommunityRatingSummary> {
  const bound = bounded ? [limit(MAX_RATING_COUNT + 1)] : [];
  const counts = await Promise.all([1, 2, 3, 4, 5].map((score) =>
    getCount(query(ratingsCollection(postId), where("score", "==", score), ...bound))));
  return summarizeRatings(counts.map((snapshot) => snapshot.data().count));
}

/**
 * Write (or remove, when score is null) a rating together with the post totals.
 * The rules reject totals computed from stale data, so try again a few times.
 */
async function writeRating(uid: string, postId: string, score: number | null): Promise<void> {
  const ratingRef = doc(ratingsCollection(postId), uid);
  for (let attempt = 1; ; attempt += 1) {
    try {
      await runTransaction(firestore(), async (transaction) => {
        const [post, rating] = await Promise.all([transaction.get(postRef(postId)), transaction.get(ratingRef)]);
        if (score === null) {
          if (!rating.exists()) return;
          transaction.delete(ratingRef);
        } else {
          transaction.set(ratingRef, { score, updatedAt: serverTimestamp() });
        }
        const totals = post.data();
        // Posts without totals wait for the moderator backfill.
        if (typeof totals?.ratingCount !== "number") return;
        const ratingCount = totals.ratingCount - (rating.exists() ? 1 : 0) + (score === null ? 0 : 1);
        const ratingSum = totals.ratingSum - (rating.data()?.score ?? 0) + (score ?? 0);
        transaction.update(postRef(postId), { ratingSum, ratingCount, ratingAverage: ratingCount ? ratingSum / ratingCount : 0 });
      });
      return;
    } catch (error) {
      const denied = error instanceof Error && "code" in error && error.code === "permission-denied";
      if (!denied || attempt === 3) throw error;
    }
  }
}

export async function saveCommunityRating(uid: string, postId: string, score: number): Promise<void> {
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error("Điểm đánh giá phải từ 1 đến 5.");
  const post = await getPublishedCommunityPost(postId);
  if (!post) throw new Error("Bài hát không còn được công khai.");
  if (post.ownerUid === uid) throw new Error("Bạn không thể tự đánh giá bài hát của mình.");
  await explainBlocked(uid, writeRating(uid, postId, score));
}

export async function deleteCommunityRating(uid: string, postId: string): Promise<void> {
  await writeRating(uid, postId, null);
}

/**
 * Moderator only: make one post's totals match its ratings. A post without totals
 * can be rated while they are being counted, so count again after every write
 * until nothing differs. Returns whether anything was written.
 */
async function recomputePostTotals(ref: DocumentReference): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const changed = await runTransaction(firestore(), async (transaction) => {
      const current = (await transaction.get(ref)).data();
      if (!current) return false;
      const { count: ratingCount, distribution } = await getCommunityRatingSummary(ref.id, false);
      const ratingSum = distribution.reduce((sum, value, index) => sum + value * (index + 1), 0);
      if (current.ratingCount === ratingCount && current.ratingSum === ratingSum) return false;
      transaction.update(ref, { ratingSum, ratingCount, ratingAverage: ratingCount ? ratingSum / ratingCount : 0 });
      return true;
    });
    if (!changed) return attempt > 0;
  }
  throw new Error("Điểm đánh giá đang thay đổi liên tục. Vui lòng thử lại.");
}

/**
 * Moderator only: (re)compute the rating totals of every post from its ratings.
 * Needed once for posts created before totals existed; safe to run again.
 */
export async function recomputeRatingTotals(): Promise<number> {
  let updated = 0;
  let cursor: CommunityPostPageCursor | undefined;
  do {
    const base = query(postsCollection(), orderBy(documentId()), limit(COMMUNITY_PAGE_LIMIT));
    const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
    const page = snapshot.docs.slice(0, COMMUNITY_PAGE_SIZE);
    for (const item of page) {
      if (await recomputePostTotals(item.ref)) updated += 1;
    }
    cursor = snapshot.docs.length > COMMUNITY_PAGE_SIZE ? page.at(-1) : undefined;
  } while (cursor);
  return updated;
}

async function createReport(uid: string, postId: string, reason: string, target?: CommentTarget): Promise<void> {
  const content = reason.trim();
  if (!content || content.length > MAX_REPORT_REASON_LENGTH) throw new Error("Lý do báo cáo phải có từ 1 đến 500 ký tự.");
  // The rules require an exact copy of the current text on comment reports.
  const commentBody = target && (await getCommunityComment(postId, target))?.body;
  const parts = [postId, target?.commentId, target?.replyId, uid].filter(Boolean);
  const reportRef = doc(firestore(), "communityReports", parts.join("_"));
  try {
    await explainBlocked(uid, setDoc(reportRef, {
      postId,
      ...target,
      ...(commentBody ? { commentBody } : {}),
      reporterUid: uid,
      reason: content,
      status: "open" as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "permission-denied") {
      const current = await getDoc(reportRef).catch(() => null);
      if (current?.exists()) throw new Error("Bạn đã báo cáo nội dung này.");
    }
    throw error;
  }
}

export async function reportCommunityPost(uid: string, postId: string, reason: string): Promise<void> {
  const post = await getPublishedCommunityPost(postId);
  if (!post) throw new Error("Bài hát không còn được công khai.");
  if (post.ownerUid === uid) throw new Error("Bạn không thể báo cáo bài hát của mình.");
  await createReport(uid, postId, reason);
}

export function reportCommunityComment(uid: string, postId: string, target: CommentTarget, reason: string): Promise<void> {
  return createReport(uid, postId, reason, target);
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
  const ref = postRef(postId);
  // A post deleted and submitted again starts from zero while its old ratings remain,
  // which would lock those raters. Posts without totals are left for the backfill.
  if (status === "published" && typeof (await getDoc(ref)).data()?.ratingCount === "number") {
    await recomputePostTotals(ref);
  }
  await updateDoc(ref, { status, updatedAt: serverTimestamp() });
}

export async function isCommunityModerator(uid: string): Promise<boolean> {
  const snapshot = await getDoc(doc(firestore(), "communityModerators", uid));
  return snapshot.exists();
}

/** Readable by the user themself and by moderators. */
export async function isUserBlocked(uid: string): Promise<boolean> {
  const snapshot = await getDoc(doc(firestore(), "blockedUsers", uid));
  return snapshot.exists();
}

export async function blockUser(moderatorUid: string, uid: string, name?: string | null): Promise<void> {
  await setDoc(doc(firestore(), "blockedUsers", uid), {
    blockedBy: moderatorUid,
    createdAt: serverTimestamp(),
    ...(name ? { name } : {}),
  });
}

export async function unblockUser(uid: string): Promise<void> {
  await deleteDoc(doc(firestore(), "blockedUsers", uid));
}

export async function listBlockedUsers(cursor?: CommunityPostPageCursor) {
  const base = query(collection(firestore(), "blockedUsers"), orderBy("createdAt", "desc"), limit(COMMUNITY_PAGE_LIMIT));
  const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
  const page = snapshot.docs.slice(0, COMMUNITY_PAGE_SIZE);
  const users: BlockedUser[] = page.map((item) => ({
    id: item.id,
    name: item.data().name ?? null,
    blockedBy: item.data().blockedBy,
    createdAt: asDate(item.data().createdAt),
  }));
  return { users, nextCursor: snapshot.docs.length > COMMUNITY_PAGE_SIZE ? page.at(-1) : undefined };
}

function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
}

/**
 * Match the title ignoring case and Vietnamese accents; key matches the source or target tone.
 * The input is newest first; "top" re-orders it by rating.
 */
export function filterCommunityPosts(posts: CommunityPost[], text: string, key: string, sort: CommunitySort = "newest"): CommunityPost[] {
  const needle = searchable(text.trim());
  const found = posts.filter((post) =>
    (!key || post.fromKey === key || post.toKey === key) && searchable(post.title).includes(needle));
  return sort === "top"
    ? found.sort((a, b) => b.ratingAverage - a.ratingAverage || b.ratingCount - a.ratingCount)
    : found;
}

/**
 * Firestore has no full-text search: download the newest published posts, at most
 * about COMMUNITY_SEARCH_LIMIT of them, and filter in the browser.
 */
export async function loadSearchablePosts() {
  const posts: CommunityPost[] = [];
  let cursor: CommunityPostPageCursor | undefined;
  do {
    const base = query(postsCollection(), where("status", "==", "published"), orderBy("updatedAt", "desc"), limit(SEARCH_BATCH_SIZE + 1));
    const snapshot = await getDocs(cursor ? query(base, startAfter(cursor)) : base);
    const page = snapshot.docs.slice(0, SEARCH_BATCH_SIZE);
    posts.push(...page.map(mapPost));
    cursor = snapshot.docs.length > SEARCH_BATCH_SIZE ? page.at(-1) : undefined;
  } while (cursor && posts.length < COMMUNITY_SEARCH_LIMIT);
  return { posts, truncated: Boolean(cursor) };
}
