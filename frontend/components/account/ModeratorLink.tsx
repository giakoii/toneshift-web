"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function ModeratorLink({ uid, onClick }: { uid: string; onClick: () => void }) {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let active = true;
    // Loaded on demand so Firestore stays out of the navbar bundle. On failure the link stays hidden.
    import("@/lib/community")
      .then(({ isCommunityModerator }) => isCommunityModerator(uid))
      .then((result) => { if (active) setAllowed(result); })
      .catch(() => {});
    return () => { active = false; };
  }, [uid]);

  return allowed ? (
    <Link href="/admin/community" onClick={onClick} className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-card">
      <ShieldCheck size={16} aria-hidden="true" /> Kiểm duyệt cộng đồng
    </Link>
  ) : null;
}
