import { deepStrictEqual, equal } from "node:assert/strict";
import { test } from "node:test";
import { filterCommunityPosts, summarizeRatings, type CommunityPost } from "@/lib/community";

function post(id: string, title: string, fromKey: string, toKey: string, ratingAverage = 0, ratingCount = 0) {
  return { id, title, fromKey, toKey, ratingAverage, ratingCount } as CommunityPost;
}

const posts = [
  post("a", "Đường về nhà", "C", "G"),
  post("b", "Mưa hồng", "D", "F#", 4, 1),
  post("c", "Đêm đông", "G", "A", 4, 3),
];
const ids = (found: CommunityPost[]) => found.map((item) => item.id);

test("title search ignores case and Vietnamese accents", () => {
  deepStrictEqual(ids(filterCommunityPosts(posts, "  duong VE ", "")), ["a"]);
  deepStrictEqual(ids(filterCommunityPosts(posts, "đêm", "")), ["c"]);
  deepStrictEqual(ids(filterCommunityPosts(posts, "mua hong", "")), ["b"]);
});

test("key filter matches the source or target tone and combines with the title", () => {
  deepStrictEqual(ids(filterCommunityPosts(posts, "", "G")), ["a", "c"]);
  deepStrictEqual(ids(filterCommunityPosts(posts, "dem", "F#")), []);
});

test("top sort orders by average then count without changing the input", () => {
  deepStrictEqual(ids(filterCommunityPosts(posts, "", "", "top")), ["c", "b", "a"]);
  deepStrictEqual(ids(posts), ["a", "b", "c"]);
});

test("rating summary derives the average from the star counts", () => {
  deepStrictEqual(summarizeRatings([1, 0, 0, 0, 1]), { average: 3, count: 2, distribution: [1, 0, 0, 0, 1] });
  equal(summarizeRatings([0, 0, 0, 0, 0]).average, 0);
});
