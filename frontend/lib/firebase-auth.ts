import { FirebaseError } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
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
  } else if (registration && (password.length < 8 || password.length > 72 || !/\p{L}/u.test(password) || !/\d/.test(password))) {
    fieldErrors.push({ field: "password", message: "Mật khẩu phải có 8 đến 72 ký tự, gồm chữ và số" });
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
