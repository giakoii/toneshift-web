import { deepStrictEqual, equal } from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { assertFails, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import {
  average, collection, count, deleteDoc, doc, getAggregateFromServer, getDoc, getDocs,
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
  const stats = await getAggregateFromServer(collection(guest, "communityPosts", id, "ratings"), {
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
  await assertFails(deleteDoc(ref));

  const remove = writeBatch(owner);
  remove.delete(post(owner));
  remove.delete(ref);
  await remove.commit();
  await assertFails(getDoc(post(guest)));
});
