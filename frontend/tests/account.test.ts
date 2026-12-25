import assert from "node:assert/strict";
import test from "node:test";
import { FirebaseError } from "firebase/app";
import { changePasswordMessage, validatePasswordChange } from "@/lib/firebase-auth";

const fields = (current: string, next: string, confirm: string) =>
  validatePasswordChange(current, next, confirm).map(({ field }) => field);

test("validates a password change", () => {
  assert.deepEqual(fields("old", "abcdefg1", "abcdefg1"), []);
  assert.deepEqual(fields("", "abcdefg1", "abcdefg1"), ["currentPassword"]);
  assert.deepEqual(fields("old", "abcde1", "abcde1"), ["newPassword"]);
  assert.deepEqual(fields("old", "abcdefgh", "abcdefgh"), ["newPassword"]);
  assert.deepEqual(fields("old", `a1${"x".repeat(71)}`, `a1${"x".repeat(71)}`), ["newPassword"]);
  assert.deepEqual(fields("old", "abcdefg1", "abcdefg2"), ["confirmPassword"]);
});

test("describes a wrong current password without mentioning email", () => {
  for (const code of ["auth/invalid-credential", "auth/wrong-password"]) {
    assert.equal(changePasswordMessage(new FirebaseError(code, "")), "Mật khẩu hiện tại không đúng");
  }
  assert.equal(changePasswordMessage(new Error("x")), "Không thể đổi mật khẩu lúc này. Vui lòng thử lại");
});
