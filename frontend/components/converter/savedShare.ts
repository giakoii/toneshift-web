export type SavedShare = { key: string; uid: string; songId: string };

/** The earlier save of this same draft, unless that song has since been deleted from the library. */
export async function reusableShare(
  last: SavedShare | null,
  key: string,
  uid: string | undefined,
  load: (uid: string, songId: string) => Promise<unknown>,
): Promise<SavedShare | null> {
  if (!last || last.key !== key || last.uid !== uid) return null;
  try {
    return (await load(last.uid, last.songId)) === null ? null : last;
  } catch {
    // Unknown (offline): keep it rather than save a second copy; the sharing panel offers a retry.
    return last;
  }
}
