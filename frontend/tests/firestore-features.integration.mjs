import { deepStrictEqual, equal } from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { assertFails, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import {
  average, collection, count, deleteDoc, doc, getAggregateFromServer, getDoc, getDocs, orderBy, runTransaction,
  limit, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch,
} from "firebase/firestore";

setLogLevel("silent");
const projectId = process.env.GCLOUD_PROJECT ?? "demo-toneshift-stage";
const endpoint = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST ?? "");
if (!projectId.startsWith("demo-") || !endpoint) {
  throw new Error("Run the Firestore suite with a local emulator and a demo project ID.");
}

const ownerUid = `owner-${randomUUID()}`;
const otherUid = `reader-${randomUUID()}`;
const moderatorUid = `moderator-${randomUUID()}`;
const chart = {
  title: "Cảm âm kiểm thử",
  inputText: "{key: Em}\n[Em] Chào [Am] bạn\n[B7] Về [Em] nhà",
  fromKey: "E",
  toKey: "G",
  fromMode: "minor",
  autoSource: true,
};

let environment, owner, other, moderator, guest;

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: endpoint[1],
      port: Number(endpoint[2]),
      rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8"),
    },
  });
  owner = environment.authenticatedContext(ownerUid).firestore();
  other = environment.authenticatedContext(otherUid).firestore();
  moderator = environment.authenticatedContext(moderatorUid).firestore();
  guest = environment.unauthenticatedContext().firestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "communityModerators", moderatorUid), { enabled: true });
  });
});

after(() => environment?.cleanup());

async function createSong() {
  const revision = randomUUID();
  const ref = doc(collection(owner, "profiles", ownerUid, "songs"));
  await setDoc(ref, { ...chart, revision, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return { ref, songId: ref.id, ownerUid, ...chart, sourceRevision: revision };
}

test("unlisted shares open by exact code, require both writes, and revoke atomically", async () => {
  const { ref, ...snapshot } = await createSong();
  const code = randomBytes(16).toString("hex");
  const pointer = doc(owner, "profiles", ownerUid, "sharing", ref.id);
  const publicDoc = doc(owner, "sharedLinks", code);
  const shared = { ...snapshot, createdAt: serverTimestamp() };
  await assertFails(setDoc(publicDoc, shared));
  await assertFails(setDoc(pointer, { code, createdAt: serverTimestamp() }));

  const create = writeBatch(owner);
  create.set(publicDoc, shared);
  create.set(pointer, { code, createdAt: serverTimestamp() });
  await create.commit();

  const guestRef = doc(guest, "sharedLinks", code);
  equal((await getDoc(guestRef)).data().inputText, chart.inputText);
  await assertFails(getDocs(query(collection(guest, "sharedLinks"), limit(1))));
  await assertFails(getDoc(doc(other, "profiles", ownerUid, "sharing", ref.id)));
  await assertFails(deleteDoc(doc(other, "sharedLinks", code)));
  await assertFails(deleteDoc(ref));

  await updateDoc(ref, { title: "Sửa bài gốc", revision: randomUUID(), updatedAt: serverTimestamp() });
  equal((await getDoc(guestRef)).data().title, chart.title);

  const revoke = writeBatch(owner);
  revoke.delete(publicDoc);
  revoke.delete(pointer);
  await revoke.commit();
  equal((await getDoc(guestRef)).exists(), false);
  await deleteDoc(ref);
});

test("private setlists keep the specified order and reject cross-account access", async () => {
  const [first, second] = await Promise.all([createSong(), createSong()]);
  const list = collection(owner, "profiles", ownerUid, "setlists");
  const ref = doc(list);
  const value = {
    name: "Buổi tối",
    songIds: [first.songId, second.songId],
    revision: randomUUID(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(list), { ...value, songIds: [first.songId, first.songId] }));
  await assertFails(setDoc(doc(list), { ...value, songIds: [`${first.songId},${second.songId}`] }));
  await assertFails(setDoc(doc(list), { ...value, songIds: ["malformed"] }));
  await setDoc(ref, value);

  const outsider = doc(other, "profiles", ownerUid, "setlists", ref.id);
  await assertFails(getDoc(outsider));
  await assertFails(updateDoc(outsider, { name: "Tên khác" }));
  await assertFails(getDocs(list));
  equal((await getDocs(query(list, limit(21)))).size, 1);
  await updateDoc(ref, {
    songIds: [second.songId, first.songId],
    revision: randomUUID(),
    updatedAt: serverTimestamp(),
  });
  deepStrictEqual((await getDoc(ref)).data().songIds, [second.songId, first.songId]);
  await deleteDoc(ref);
});

test("community moderation protects drafts, enables engagement after approval, and hides removed posts", async () => {
  const { ref, ...snapshot } = await createSong();
  const id = `${ownerUid}_${ref.id}`;
  const post = (db) => doc(db, "communityPosts", id);
  const comment = (db, commentId) => doc(db, "communityPosts", id, "comments", commentId);
  const rating = (db, uid) => doc(db, "communityPosts", id, "ratings", uid);
  const reportId = `${id}_${otherUid}`;
  const report = (db) => doc(db, "communityReports", reportId);
  const now = serverTimestamp;

  await assertFails(setDoc(doc(other, "communityModerators", otherUid), { enabled: true }));
  equal((await getDoc(post(owner))).exists(), false);
  await assertFails(getDoc(post(guest)));
  await assertFails(setDoc(post(owner), { ...snapshot, status: "published", createdAt: now(), updatedAt: now() }));
  await setDoc(post(owner), { ...snapshot, status: "pending", createdAt: now(), updatedAt: now() });
  await assertFails(getDoc(post(guest)));
  await assertFails(updateDoc(post(owner), { status: "published", updatedAt: now() }));
  await assertFails(updateDoc(post(other), { status: "published", updatedAt: now() }));
  await updateDoc(post(moderator), { status: "published", updatedAt: now() });
  equal((await getDoc(post(guest))).data().status, "published");
  const visible = query(collection(guest, "communityPosts"), where("status", "==", "published"), limit(21));
  equal((await getDocs(visible)).docs.some((item) => item.id === id), true);
  await assertFails(getDocs(query(collection(guest, "communityPosts"), limit(21))));

  const message = doc(collection(other, "communityPosts", id, "comments"));
  await setDoc(message, { authorUid: otherUid, body: "Cảm ơn bạn!", createdAt: now() });
  equal((await getDoc(comment(guest, message.id))).data().body, "Cảm ơn bạn!");
  await assertFails(deleteDoc(comment(owner, message.id)));
  await deleteDoc(comment(moderator, message.id));

  await assertFails(setDoc(rating(owner, ownerUid), { score: 5, updatedAt: now() }));
  await assertFails(setDoc(rating(other, otherUid), { score: 6, updatedAt: now() }));
  await setDoc(rating(other, otherUid), { score: 4, updatedAt: now() });
  await assertFails(deleteDoc(rating(owner, otherUid)));
  const stats = await getAggregateFromServer(query(collection(guest, "communityPosts", id, "ratings"), limit(1001)), {
    total: count(), average: average("score"),
  });
  deepStrictEqual(stats.data(), { total: 1, average: 4 });

  const reportData = { postId: id, reporterUid: otherUid, reason: "Kiểm tra nội dung", status: "open", createdAt: now(), updatedAt: now() };
  await assertFails(setDoc(doc(owner, "communityReports", `${id}_${ownerUid}`), { ...reportData, reporterUid: ownerUid }));
  await assertFails(getDoc(report(other)));
  await setDoc(report(other), reportData);
  await assertFails(getDoc(report(owner)));
  await assertFails(updateDoc(report(other), { status: "resolved", updatedAt: now() }));
  await updateDoc(report(moderator), { status: "resolved", updatedAt: now() });
  await updateDoc(post(moderator), { status: "hidden", updatedAt: now() });
  await assertFails(getDoc(post(guest)));
  // A hidden post can no longer be deleted, but its song still can.
  const remove = writeBatch(owner);
  remove.delete(post(owner));
  remove.delete(ref);
  await assertFails(remove.commit());
  await deleteDoc(ref);
  await assertFails(getDoc(post(guest)));
});

async function publishPost(extra = {}) {
  const { ref, ...snapshot } = await createSong();
  const id = `${ownerUid}_${ref.id}`;
  await setDoc(doc(owner, "communityPosts", id), {
    ...snapshot, ...extra, status: "pending", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(moderator, "communityPosts", id), { status: "published", updatedAt: serverTimestamp() });
  return id;
}

const emptyTotals = { ratingSum: 0, ratingCount: 0, ratingAverage: 0 };
const totals = (ratingSum, ratingCount) => ({ ratingSum, ratingCount, ratingAverage: ratingCount ? ratingSum / ratingCount : 0 });
const signedIn = (uid, token) => environment.authenticatedContext(uid, token).firestore();
const newId = () => doc(collection(guest, "ids")).id;

test("comment names, edits, replies, tombstones and likes are enforced", async () => {
  const id = await publishPost();
  const readerUid = `named-${randomUUID()}`;
  const reader = signedIn(readerUid, { name: "Tên đăng nhập" });
  const path = ["communityPosts", id, "comments", newId()];
  const comment = (db) => doc(db, ...path);
  const reply = (db, replyId) => doc(db, ...path, "replies", replyId);
  const value = (extra) => ({ authorUid: readerUid, body: "Hay quá", createdAt: serverTimestamp(), ...extra });

  await assertFails(setDoc(comment(reader), value({ authorName: "Người khác" })));
  await assertFails(setDoc(doc(reader, "communityPosts", id, "comments", "short"), value()));
  await assertFails(setDoc(reply(reader, newId()), value()));
  await setDoc(comment(reader), value({ authorName: "Tên đăng nhập" }));
  await setDoc(doc(reader, "profiles", readerUid), { displayName: "Tên hồ sơ", updatedAt: serverTimestamp() });
  await setDoc(doc(collection(reader, "communityPosts", id, "comments")), value({ authorName: "Tên hồ sơ" }));
  await setDoc(doc(collection(reader, "communityPosts", id, "comments")), value());

  await assertFails(updateDoc(comment(other), { body: "Sửa hộ", editedAt: serverTimestamp() }));
  await assertFails(updateDoc(comment(moderator), { body: "Sửa hộ", editedAt: serverTimestamp() }));
  await assertFails(updateDoc(comment(reader), { body: "Thiếu thời gian" }));
  await assertFails(updateDoc(comment(reader), { body: " ", editedAt: serverTimestamp() }));
  await assertFails(updateDoc(comment(reader), { body: "Đổi tên", authorName: "X", editedAt: serverTimestamp() }));
  await updateDoc(comment(reader), { body: "Đã sửa", editedAt: serverTimestamp() });

  const replyId = newId();
  const answer = { authorUid: otherUid, body: "Đồng ý", createdAt: serverTimestamp() };
  await assertFails(setDoc(reply(guest, replyId), answer));
  await setDoc(reply(other, replyId), answer);
  await assertFails(setDoc(doc(other, ...path, "replies", replyId, "replies", newId()), answer));
  await assertFails(updateDoc(reply(reader, replyId), { body: "Sửa hộ", editedAt: serverTimestamp() }));
  await updateDoc(reply(other, replyId), { body: "Rất đồng ý", editedAt: serverTimestamp() });
  equal((await getDocs(query(collection(guest, ...path, "replies"), orderBy("createdAt"), limit(21)))).size, 1);

  for (const base of [path, [...path, "replies", replyId]]) {
    const like = (db, uid) => doc(db, ...base, "likes", uid);
    const now = () => ({ createdAt: serverTimestamp() });
    await assertFails(setDoc(like(guest, otherUid), now()));
    await assertFails(setDoc(like(other, ownerUid), now()));
    await assertFails(setDoc(like(other, otherUid), { createdAt: serverTimestamp(), extra: true }));
    await setDoc(like(other, otherUid), now());
    await assertFails(deleteDoc(like(reader, otherUid)));
    const likes = collection(guest, ...base, "likes");
    await assertFails(getDocs(likes));
    await assertFails(getDocs(query(likes, limit(1002))));
    await assertFails(getAggregateFromServer(likes, { total: count() }));
    equal((await getAggregateFromServer(query(likes, limit(1001)), { total: count() })).data().total, 1);
    equal((await getDocs(query(likes, limit(1001)))).size, 1);
    await deleteDoc(like(other, otherUid));
  }

  const createdAt = (await getDoc(comment(guest))).data().createdAt;
  const tombstone = { authorUid: readerUid, createdAt, body: "", deleted: true };
  await assertFails(setDoc(comment(other), tombstone));
  await assertFails(setDoc(comment(reader), { ...tombstone, body: "còn nội dung" }));
  await setDoc(comment(reader), tombstone);
  equal((await getDoc(reply(guest, replyId))).data().body, "Rất đồng ý");
  await assertFails(updateDoc(comment(reader), { body: "Khôi phục", editedAt: serverTimestamp() }));
  await assertFails(setDoc(reply(other, newId()), answer));
  await assertFails(setDoc(doc(other, ...path, "likes", otherUid), { createdAt: serverTimestamp() }));
  await assertFails(deleteDoc(reply(reader, replyId)));
  await deleteDoc(reply(moderator, replyId));
});

test("comment and reply reports reach moderators only", async () => {
  const id = await publishPost();
  const commentId = newId();
  const replyId = newId();
  const base = ["communityPosts", id, "comments", commentId];
  await setDoc(doc(other, ...base), { authorUid: otherUid, body: "Spam", createdAt: serverTimestamp() });
  await setDoc(doc(other, ...base, "replies", replyId), { authorUid: otherUid, body: "Spam nữa", createdAt: serverTimestamp() });

  const data = (reporterUid, extra) => ({
    postId: id, reporterUid, reason: "Spam", status: "open",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });
  const report = (db, reportId) => doc(db, "communityReports", reportId);
  const mine = `${id}_${commentId}_${ownerUid}`;
  await assertFails(setDoc(report(other, `${id}_${commentId}_${otherUid}`), data(otherUid, { commentId })));
  await assertFails(setDoc(report(owner, `${id}_${ownerUid}`), data(ownerUid, { commentId })));
  await assertFails(setDoc(report(owner, mine), data(ownerUid, { commentId: newId() })));
  await assertFails(setDoc(report(owner, `${id}_${ownerUid}`), data(ownerUid, { replyId })));
  // The report must carry an exact copy of the reported text.
  await assertFails(setDoc(report(owner, mine), data(ownerUid, { commentId })));
  await assertFails(setDoc(report(owner, mine), data(ownerUid, { commentId, commentBody: "Khác" })));
  // The post owner may report comments on their own post.
  await setDoc(report(owner, mine), data(ownerUid, { commentId, commentBody: "Spam" }));
  const replyReport = `${id}_${commentId}_${replyId}_${ownerUid}`;
  await setDoc(report(owner, replyReport), data(ownerUid, { commentId, replyId, commentBody: "Spam nữa" }));
  await assertFails(getDoc(report(other, mine)));
  const open = query(collection(moderator, "communityReports"), where("status", "==", "open"), orderBy("updatedAt", "desc"), limit(21));
  equal((await getDocs(open)).docs.some((item) => item.id === replyReport), true);
  const edit = (body) => updateDoc(doc(other, ...base), { body, editedAt: serverTimestamp() });
  const again = (commentBody) => setDoc(report(owner, mine), data(ownerUid, { commentId, commentBody }));
  // Not while the first report is still open, even after an edit.
  await edit("Quảng cáo");
  await assertFails(again("Quảng cáo"));
  await edit("Spam");
  await updateDoc(report(moderator, mine), { status: "resolved", updatedAt: serverTimestamp() });
  // Nor after it is resolved, until the text changes.
  await assertFails(again("Spam"));
  await edit("Quảng cáo");
  await assertFails(again("Spam"));
  await assertFails(setDoc(report(other, mine), data(otherUid, { commentId, commentBody: "Quảng cáo" })));
  await again("Quảng cáo");
  equal((await getDoc(report(moderator, mine))).data().status, "open");
  await updateDoc(report(moderator, mine), { status: "resolved", updatedAt: serverTimestamp() });
  await edit("Spam");

  // Moderators can still review comments after the post is hidden.
  await updateDoc(doc(moderator, "communityPosts", id), { status: "hidden", updatedAt: serverTimestamp() });
  equal((await getDoc(doc(moderator, ...base))).data().body, "Spam");
  equal((await getDoc(doc(moderator, ...base, "replies", replyId))).data().body, "Spam nữa");
  await assertFails(getDoc(doc(guest, ...base)));
});

test("blocked users cannot write and only moderators manage the block list", async () => {
  const id = await publishPost(emptyTotals);
  const badUid = `blocked-${randomUUID()}`;
  const bad = signedIn(badUid);
  const commentId = newId();
  const base = ["communityPosts", id, "comments", commentId];
  const text = () => ({ authorUid: badUid, body: "Xin chào", createdAt: serverTimestamp() });
  await setDoc(doc(bad, ...base), text());
  const ownReply = doc(bad, ...base, "replies", newId());
  await setDoc(ownReply, text());
  const badSong = doc(collection(bad, "profiles", badUid, "songs"));
  const revision = randomUUID();
  await setDoc(badSong, { ...chart, revision, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  const badPost = doc(bad, "communityPosts", `${badUid}_${badSong.id}`);
  const postData = {
    ...chart, ownerUid: badUid, songId: badSong.id, sourceRevision: revision, status: "pending",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };

  const entry = (db, uid = badUid) => doc(db, "blockedUsers", uid);
  const block = { blockedBy: moderatorUid, createdAt: serverTimestamp(), name: "Người spam" };
  await assertFails(setDoc(entry(bad), block));
  await assertFails(setDoc(entry(other), { ...block, blockedBy: otherUid }));
  await assertFails(setDoc(entry(moderator, moderatorUid), block));
  await assertFails(setDoc(entry(moderator), { ...block, blockedBy: otherUid }));
  await setDoc(entry(moderator), block);
  await assertFails(deleteDoc(entry(bad)));
  await assertFails(getDoc(entry(other)));
  equal((await getDoc(entry(bad))).exists(), true);
  equal((await getDocs(query(collection(moderator, "blockedUsers"), orderBy("createdAt", "desc"), limit(21)))).size, 1);
  await assertFails(getDocs(query(collection(other, "blockedUsers"), limit(21))));

  await assertFails(setDoc(badPost, postData));
  await assertFails(setDoc(doc(collection(bad, "communityPosts", id, "comments")), text()));
  await assertFails(setDoc(doc(bad, ...base, "replies", newId()), text()));
  await assertFails(updateDoc(doc(bad, ...base), { body: "Sửa", editedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(bad, ...base, "likes", badUid), { createdAt: serverTimestamp() }));
  const rate = writeBatch(bad);
  rate.set(doc(bad, "communityPosts", id, "ratings", badUid), { score: 1, updatedAt: serverTimestamp() });
  rate.update(doc(bad, "communityPosts", id), totals(1, 1));
  await assertFails(rate.commit());
  await assertFails(setDoc(doc(bad, "communityReports", `${id}_${badUid}`), {
    postId: id, reporterUid: badUid, reason: "Spam", status: "open",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));

  await assertFails(updateDoc(ownReply, { body: "Sửa", editedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(bad, ...base, "replies", ownReply.id, "likes", badUid), { createdAt: serverTimestamp() }));

  await deleteDoc(entry(moderator));
  await setDoc(badPost, postData);
  // Resubmitting a withdrawn post is a new submission, so it is blocked too.
  await updateDoc(badPost, { status: "withdrawn", updatedAt: serverTimestamp() });
  await setDoc(entry(moderator), block);
  await assertFails(updateDoc(badPost, { status: "pending", updatedAt: serverTimestamp() }));
  await deleteDoc(entry(moderator));
  await updateDoc(badPost, { status: "pending", updatedAt: serverTimestamp() });
  await setDoc(doc(bad, ...base, "likes", badUid), { createdAt: serverTimestamp() });
});

test("rating totals only move together with the matching rating write", async () => {
  const forged = { ratingSum: 500, ratingCount: 100, ratingAverage: 5 };
  await assertFails(publishPost(forged));
  const id = await publishPost(emptyTotals);
  const secondUid = `second-${randomUUID()}`;
  const second = signedIn(secondUid);
  const post = (db) => doc(db, "communityPosts", id);
  const rating = (db, uid) => doc(db, "communityPosts", id, "ratings", uid);
  const rate = (db, uid, score, next) => {
    const batch = writeBatch(db);
    if (score === null) batch.delete(rating(db, uid));
    else batch.set(rating(db, uid), { score, updatedAt: serverTimestamp() });
    if (next) batch.update(post(db), next);
    return batch.commit();
  };
  const stored = async () => {
    const { ratingSum, ratingCount, ratingAverage } = (await getDoc(post(guest))).data();
    return { ratingSum, ratingCount, ratingAverage };
  };

  // Totals without a rating write, and a rating without totals.
  await assertFails(updateDoc(post(other), totals(5, 1)));
  await assertFails(updateDoc(post(owner), totals(5, 1)));
  await assertFails(rate(other, otherUid, 4));
  // Forged totals.
  await assertFails(rate(other, otherUid, 4, totals(5, 1)));
  await assertFails(rate(other, otherUid, 4, totals(8, 2)));
  await assertFails(rate(other, otherUid, 4, { ...totals(4, 1), ratingAverage: 5 }));
  await assertFails(rate(other, otherUid, 4, { ...totals(4, 1), title: "Đổi tên" }));
  await rate(other, otherUid, 4, totals(4, 1));
  await rate(second, secondUid, 5, totals(9, 2));
  deepStrictEqual(await stored(), totals(9, 2));

  await assertFails(rate(other, otherUid, 1, totals(9, 2)));
  await assertFails(rate(other, otherUid, 1, totals(1, 1)));
  await rate(other, otherUid, 2, totals(7, 2));
  await assertFails(rate(other, otherUid, null));
  await assertFails(rate(other, otherUid, null, totals(7, 2)));
  await assertFails(updateDoc(post(other), totals(10, 2)));
  await rate(other, otherUid, null, totals(5, 1));
  deepStrictEqual(await stored(), totals(5, 1));

  // The owner cannot reset totals by resubmitting, nor edit them.
  await updateDoc(post(owner), { status: "withdrawn", updatedAt: serverTimestamp() });
  await assertFails(updateDoc(post(owner), { status: "pending", updatedAt: serverTimestamp(), ...emptyTotals }));
  await updateDoc(post(owner), { status: "pending", updatedAt: serverTimestamp() });
  await updateDoc(post(moderator), { status: "published", updatedAt: serverTimestamp() });
  const top = query(collection(guest, "communityPosts"), where("status", "==", "published"),
    orderBy("ratingAverage", "desc"), orderBy("ratingCount", "desc"), limit(21));
  equal((await getDocs(top)).docs[0].id, id);
  await getDocs(query(collection(guest, "communityPosts"), where("status", "==", "published"), limit(101)));
  await assertFails(getDocs(query(collection(guest, "communityPosts"), where("status", "==", "published"), limit(102))));
});

test("legacy posts stay rateable until a moderator backfills the totals", async () => {
  const id = await publishPost();
  const post = (db) => doc(db, "communityPosts", id);
  const rating = doc(other, "communityPosts", id, "ratings", otherUid);
  await setDoc(rating, { score: 3, updatedAt: serverTimestamp() });
  await setDoc(rating, { score: 4, updatedAt: serverTimestamp() });
  await deleteDoc(rating);
  await setDoc(rating, { score: 4, updatedAt: serverTimestamp() });

  // Raters cannot create the totals themselves.
  const batch = writeBatch(other);
  batch.set(rating, { score: 5, updatedAt: serverTimestamp() });
  batch.update(post(other), totals(5, 1));
  await assertFails(batch.commit());
  await assertFails(updateDoc(post(other), totals(4, 1)));
  await assertFails(updateDoc(post(owner), totals(4, 1)));
  await assertFails(updateDoc(post(moderator), { ratingSum: 4, ratingCount: 1, ratingAverage: 5 }));
  await assertFails(updateDoc(post(moderator), { ...totals(4, 1), title: "Đổi tên" }));
  await updateDoc(post(moderator), totals(4, 1));

  // Once backfilled, an unmatched rating write is rejected; a transaction works.
  await assertFails(setDoc(rating, { score: 5, updatedAt: serverTimestamp() }));
  await runTransaction(other, async (transaction) => {
    await transaction.get(post(other));
    transaction.set(rating, { score: 5, updatedAt: serverTimestamp() });
    transaction.update(post(other), totals(5, 1));
  });
  equal((await getDoc(post(guest))).data().ratingAverage, 5);

  // Submitting a deleted post again starts from zero and locks the old rater
  // until a moderator recounts, which the client does before approving.
  const songRef = doc(owner, "profiles", ownerUid, "songs", id.slice(ownerUid.length + 1));
  const source = (await getDoc(songRef)).data();
  const song = Object.fromEntries(Object.keys(chart).map((key) => [key, source[key]]));
  await deleteDoc(post(owner));
  await setDoc(post(owner), {
    ...song, ownerUid, songId: songRef.id, sourceRevision: source.revision, status: "pending", ...emptyTotals,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  const rerate = () => {
    const change = writeBatch(other);
    change.set(rating, { score: 2, updatedAt: serverTimestamp() });
    change.update(post(other), totals(2, 1));
    return change.commit();
  };
  await updateDoc(post(moderator), totals(5, 1));
  await updateDoc(post(moderator), { status: "published", updatedAt: serverTimestamp() });
  await rerate();
  deepStrictEqual((await getDoc(post(guest))).data().ratingSum, 2);

  // A rating left behind by a deleted post can still be removed.
  await deleteDoc(post(owner));
  await deleteDoc(rating);
});

test("blocked users cannot create share links", async () => {
  const { ref, ...snapshot } = await createSong();
  const code = randomBytes(16).toString("hex");
  const share = () => {
    const batch = writeBatch(owner);
    batch.set(doc(owner, "sharedLinks", code), { ...snapshot, createdAt: serverTimestamp() });
    batch.set(doc(owner, "profiles", ownerUid, "sharing", ref.id), { code, createdAt: serverTimestamp() });
    return batch.commit();
  };
  const entry = doc(moderator, "blockedUsers", ownerUid);
  await setDoc(entry, { blockedBy: moderatorUid, createdAt: serverTimestamp() });
  await assertFails(share());
  await deleteDoc(entry);
  await share();
});

test("owners cannot bring back a post a moderator hid", async () => {
  const id = await publishPost(emptyTotals);
  const change = (db, status) => updateDoc(doc(db, "communityPosts", id), { status, updatedAt: serverTimestamp() });
  await change(moderator, "hidden");
  await assertFails(change(owner, "withdrawn"));
  await assertFails(change(owner, "pending"));
});

test("owners cannot delete a hidden post and submit the song again", async () => {
  const { ref, ...snapshot } = await createSong();
  const id = `${ownerUid}_${ref.id}`;
  const post = (db) => doc(db, "communityPosts", id);
  const submit = () => setDoc(post(owner), {
    ...snapshot, status: "pending", createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await submit();
  await updateDoc(post(moderator), { status: "published", updatedAt: serverTimestamp() });
  // A visible post still has to go together with its song.
  await assertFails(deleteDoc(ref));
  await updateDoc(post(moderator), { status: "hidden", updatedAt: serverTimestamp() });

  await assertFails(deleteDoc(post(owner)));
  await assertFails(submit());
  await deleteDoc(ref);
  // Recreating the song under the same ID does not free the post either.
  const { sourceRevision } = snapshot;
  await setDoc(ref, { ...chart, revision: sourceRevision, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  await assertFails(submit());
  equal((await getDoc(post(moderator))).data().status, "hidden");
});

test("public rating queries are bounded, moderator recounts are not", async () => {
  const id = await publishPost(emptyTotals);
  const ratings = (db) => collection(db, "communityPosts", id, "ratings");
  const total = (source) => getAggregateFromServer(source, { total: count() });
  await assertFails(getDocs(ratings(guest)));
  await assertFails(total(ratings(guest)));
  await assertFails(total(query(ratings(guest), where("score", "==", 5), limit(1002))));
  await total(query(ratings(guest), where("score", "==", 5), limit(1001)));
  await total(query(ratings(moderator), where("score", "==", 5)));
});
