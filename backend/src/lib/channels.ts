/**
 * Where a sale or order came from. Stored as text, not a database enum, so a
 * new channel is a change here and in the dashboard's copy
 * (src/app/portfolio/dashboard/_data/channels.ts), with no migration.
 */
export const CHANNELS = [
  "WEBSITE",
  "PHONE",
  "WHATSAPP",
  "SOCIAL",
  "WALK_IN",
  "B2B",
  "DARAZ",
  "NEPAL_CAN_MOVE",
  "OTHER",
] as const;

export type Channel = (typeof CHANNELS)[number];

export function isChannel(v: unknown): v is Channel {
  return typeof v === "string" && (CHANNELS as readonly string[]).includes(v);
}

/** A channel from a request body: a known one, null to clear, undefined to leave. */
export function channelFrom(v: unknown): Channel | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  return isChannel(v) ? v : undefined;
}

/** How the dashboard names each channel, for history lines. */
const LABELS: Record<Channel, string> = {
  WEBSITE: "Website",
  PHONE: "Phone call",
  WHATSAPP: "WhatsApp",
  SOCIAL: "Facebook / TikTok",
  WALK_IN: "Walk-in",
  B2B: "B2B shop",
  DARAZ: "Daraz",
  NEPAL_CAN_MOVE: "Nepal Can Move",
  OTHER: "Other",
};

export function channelLabel(c: string | null | undefined): string {
  return c && isChannel(c) ? LABELS[c] : c ?? "";
}
