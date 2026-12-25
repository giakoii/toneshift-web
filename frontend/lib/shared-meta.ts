const SHARE_CODE = /^[0-9a-f]{32}$/;
const TIMEOUT_MS = 2000;

export function isShareCode(code: string): boolean {
  return SHARE_CODE.test(code);
}

/**
 * Đọc tên bài của liên kết chia sẻ qua Firestore REST (rules cho phép đọc ẩn danh theo mã).
 * Trả về null khi không đọc được. Không ghi log vì mã chia sẻ là quyền truy cập.
 */
export async function fetchSharedTitle(
  code: string,
  config: { projectId?: string; apiKey?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const { projectId, apiKey } = config;
  if (!isShareCode(code) || !projectId || !apiKey) return null;

  const query = new URLSearchParams({ key: apiKey, "mask.fieldPaths": "title" });
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/sharedLinks/${code}?${query}`;
  try {
    const response = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = (await response.json()) as { fields?: { title?: { stringValue?: unknown } } };
    const title = body.fields?.title?.stringValue;
    return typeof title === "string" ? title.trim() || null : null;
  } catch {
    return null;
  }
}
