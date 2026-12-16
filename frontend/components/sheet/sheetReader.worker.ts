import { readSheetScore } from "@/lib/sheet/musicxml";
import type { SheetScore } from "@/lib/sheet/types";

export type ParserReply = { score: SheetScore } | { error: string };

self.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
  let reply: ParserReply;
  try {
    reply = { score: await readSheetScore(data) };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : "Không đọc được tệp MusicXML." };
  }
  self.postMessage(reply);
};
