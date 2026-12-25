import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from "firebase/auth";
import type { AuthFormState } from "@/app/(auth)/actions";
import type { FieldErrorItem } from "@/types/auth";
import { getFirebaseApp, isFirebaseConfigured } from "@/lib/firebase-client";

function getToneShiftAuth() {
  return getAuth(getFirebaseApp());
}

function validateEmail(email: string): FieldErrorItem[] {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return [];
  return [{ field: "email", message: "Vui lòng nhập địa chỉ email hợp lệ" }];
}

const PASSWORD_RULE = "Mật khẩu phải có 8 đến 72 ký tự, gồm chữ và số";

function isStrongPassword(password: string): boolean {
  return password.length >= 8 && password.length <= 72 && /\p{L}/u.test(password) && /\d/.test(password);
}

export function validatePasswordChange(current: string, next: string, confirm: string): FieldErrorItem[] {
  const errors: FieldErrorItem[] = [];
  if (!current) errors.push({ field: "currentPassword", message: "Vui lòng nhập mật khẩu hiện tại" });
  if (!isStrongPassword(next)) errors.push({ field: "newPassword", message: PASSWORD_RULE });
  if (next !== confirm) errors.push({ field: "confirmPassword", message: "Mật khẩu nhập lại không khớp" });
  return errors;
}

export function changePasswordMessage(error: unknown): string {
  switch (error instanceof FirebaseError ? error.code : "") {
    case "auth/invalid-credential":
    case "auth/wrong-password":
      return "Mật khẩu hiện tại không đúng";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
    case "auth/too-many-requests":
      return firebaseAuthMessage(error);
    case "auth/network-request-failed":
      return "Không có kết nối mạng. Vui lòng thử lại";
    case "auth/requires-recent-login":
    case "auth/user-token-expired":
    case "auth/user-mismatch":
    case "auth/user-not-found":
    case "auth/user-disabled":
      return "Phiên đăng nhập không còn hợp lệ. Hãy đăng xuất rồi đăng nhập lại";
    default:
      return "Không thể đổi mật khẩu lúc này. Vui lòng thử lại";
  }
}

export async function changeFirebasePassword(user: User, current: string, next: string): Promise<void> {
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? "", current));
  await updatePassword(user, next);
}

export function firebaseAuthMessage(error: unknown): string {
  switch (error instanceof FirebaseError ? error.code : "") {
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/user-disabled":
      return "Email hoặc mật khẩu không đúng";
    case "auth/email-already-in-use":
    case "auth/account-exists-with-different-credential":
      return "Hãy đăng nhập bằng phương thức bạn đã dùng với email này";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Mật khẩu chưa đáp ứng yêu cầu bảo mật";
    case "auth/too-many-requests":
      return "Bạn đã thao tác quá nhiều lần. Vui lòng thử lại sau";
    case "auth/popup-blocked":
      return "Hãy cho phép cửa sổ bật lên để đăng nhập với Google";
    case "auth/unauthorized-domain":
    case "auth/operation-not-allowed":
      return "Phương thức đăng nhập này chưa được cấu hình cho trang web";
    default:
      return "Không thể xác thực lúc này. Vui lòng thử lại";
  }
}

export async function submitFirebaseCredentials(
  formData: FormData,
  registration: boolean,
): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const fieldErrors = validateEmail(email);

  if (registration && (!name || name.length > 100)) {
    fieldErrors.push({ field: "name", message: "Vui lòng nhập họ và tên từ 1 đến 100 ký tự" });
  }
  if (!password) {
    fieldErrors.push({ field: "password", message: "Vui lòng nhập mật khẩu" });
  } else if (registration && !isStrongPassword(password)) {
    fieldErrors.push({ field: "password", message: PASSWORD_RULE });
  }
  if (fieldErrors.length) return { fieldErrors };

  try {
    const auth = getToneShiftAuth();
    if (!registration) {
      await signInWithEmailAndPassword(auth, email, password);
      return {};
    }

    const { user } = await createUserWithEmailAndPassword(auth, email, password);
    // The account already exists if the display-name request fails.
    await updateProfile(user, { displayName: name }).catch(() => {});
    return {};
  } catch (error) {
    return { error: firebaseAuthMessage(error) };
  }
}

export async function resetFirebasePassword(email: string): Promise<void> {
  await sendPasswordResetEmail(getToneShiftAuth(), email.trim()).catch((error: unknown) => {
    if (!(error instanceof FirebaseError) || error.code !== "auth/user-not-found") throw error;
  });
}

export async function signInWithFirebaseGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(getToneShiftAuth(), provider);
}

export async function signOutFirebase(): Promise<void> {
  if (isFirebaseConfigured()) await signOut(getToneShiftAuth());
}
