"use client";

import { createContext, useContext } from "react";

/**
 * Tabs stay mounted once opened, so going back to one shows what it showed
 * at once. `visit` goes up each time its tab is opened again; pages include
 * it in their fetch so they refresh quietly behind what is already on screen
 * (a sale added on another tab shows up on Overview).
 */
export const TabContext = createContext<{ visit: number }>({ visit: 0 });

export function useTabVisit(): number {
  return useContext(TabContext).visit;
}
