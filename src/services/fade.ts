import { create } from "zustand";
import { persist } from "zustand/middleware";

export const useFade = create(
  persist(() => ({ seconds: 0 }), { name: "aura-crossfade" }),
);
