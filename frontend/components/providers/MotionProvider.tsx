"use client";

import { MotionConfig } from "framer-motion";

/** Tắt chuyển động dịch chuyển/co giãn của framer-motion khi người dùng bật "giảm chuyển động". */
export default function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
