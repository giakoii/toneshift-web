"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createConverterStore, useConverterStore, type ConverterDraft } from "@/store/converterStore";

const DraftContext = createContext(useConverterStore);
type DraftState = ReturnType<typeof useConverterStore.getState>;

export function ConverterDraftProvider({ draft, children }: { draft: ConverterDraft; children: ReactNode }) {
  const [store] = useState(() => createConverterStore(draft));
  return <DraftContext.Provider value={store}>{children}</DraftContext.Provider>;
}

export function useConverterDraftApi() {
  return useContext(DraftContext);
}

export function useConverterDraft<T>(selector: (state: DraftState) => T): T {
  return useStore(useConverterDraftApi(), selector);
}
