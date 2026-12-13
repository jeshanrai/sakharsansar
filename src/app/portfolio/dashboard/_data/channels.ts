// Where a sale or order came from. Keep in step with the backend's list
// (backend/src/lib/channels.ts): a value it doesn't know is not saved.

export type Channel =
  | "WEBSITE"
  | "PHONE"
  | "WHATSAPP"
  | "SOCIAL"
  | "WALK_IN"
  | "B2B"
  | "DARAZ"
  | "NEPAL_CAN_MOVE"
  | "OTHER";

export const CHANNELS: { id: Channel; label: string; color: string }[] = [
  { id: "WEBSITE", label: "Website", color: "#B8763E" },
  { id: "PHONE", label: "Phone call", color: "#4A5D3A" },
  { id: "WHATSAPP", label: "WhatsApp", color: "#2F8F5B" },
  { id: "SOCIAL", label: "Facebook / TikTok", color: "#3B6FB6" },
  { id: "WALK_IN", label: "Walk-in", color: "#9A5F2E" },
  { id: "B2B", label: "B2B shop", color: "#6D4FB0" },
  { id: "DARAZ", label: "Daraz", color: "#E0662F" },
  { id: "NEPAL_CAN_MOVE", label: "Nepal Can Move", color: "#C4623E" },
  { id: "OTHER", label: "Other", color: "#7A6A5C" },
];

/** Channels staff can pick for an order they enter (the website enters its own). */
export const ORDER_CHANNELS = CHANNELS.filter((c) => c.id !== "WEBSITE" && c.id !== "B2B");

export function channelLabel(id: string | null | undefined): string {
  if (!id) return "Not set";
  return CHANNELS.find((c) => c.id === id)?.label ?? id;
}

export function channelColor(id: string | null | undefined): string {
  return CHANNELS.find((c) => c.id === id)?.color ?? "#D9CCBA";
}
