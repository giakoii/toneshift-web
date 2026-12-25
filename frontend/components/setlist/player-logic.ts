// Pure logic for the setlist player, kept free of React so it can be unit tested.

const SWIPE_MIN_DISTANCE = 48;
/** A swipe must travel this many times further sideways than up or down. */
const SWIPE_HORIZONTAL_RATIO = 1.5;

export type SongOffset = -1 | 1;

export function swipeOffset(dx: number, dy: number): SongOffset | 0 {
  if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * SWIPE_HORIZONTAL_RATIO) return 0;
  // Swipe left advances; swipe right goes back.
  return dx < 0 ? 1 : -1;
}

export function keyOffset(event: {
  key: string;
  defaultPrevented?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
}): SongOffset | 0 {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return 0;
  const target = event.target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? "")) return 0;
  if (event.key === "ArrowRight") return 1;
  if (event.key === "ArrowLeft") return -1;
  return 0;
}

/**
 * Caches successful lookups, including `null` (the item does not exist).
 * A rejected lookup is forgotten, so the next call tries again.
 */
export function createCachedLoader<T>(load: (id: string) => Promise<T>) {
  const cache = new Map<string, Promise<T>>();
  return (id: string): Promise<T> => {
    let result = cache.get(id);
    if (!result) {
      result = load(id);
      cache.set(id, result);
      result.catch(() => cache.delete(id));
    }
    return result;
  };
}
