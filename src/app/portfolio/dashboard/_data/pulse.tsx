"use client";

import { createContext, useContext } from "react";
import type { Pulse } from "./types";

/**
 * What needs attention (dashboard/pulse), checked about once a minute while
 * the dashboard is open and on screen. `tick` goes up whenever a new order or
 * enquiry arrives; pages that list those include it in their fetch so they
 * refresh on their own.
 */
export interface PulseState {
  pulse: Pulse | null;
  tick: number;
}

export const PulseContext = createContext<PulseState>({ pulse: null, tick: 0 });

export function usePulse(): PulseState {
  return useContext(PulseContext);
}
