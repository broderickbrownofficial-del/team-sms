import type { ChannelProviderType } from "@sms/shared";

export type CatalogGroupId = "messaging" | "reviews" | "social" | "website";

export interface CatalogEntry {
  id: string;
  name: string;
  description: string;
  /** Workable in the mock; everything else shows "Coming later". */
  connectType?: ChannelProviderType;
  free?: boolean;
}

export const CATALOG_GROUPS: Array<{ id: CatalogGroupId; label: string; entries: CatalogEntry[] }> = [
  {
    id: "messaging",
    label: "Messaging",
    entries: [
      { id: "facebook", name: "Facebook", description: "Connect Facebook page for direct/messenger messages, post comments and reviews/ratings." },
      { id: "instagram", name: "Instagram", description: "Connect Instagram business/professional account for direct messages, story mentions and story replies." },
      { id: "sms-telnyx", name: "SMS (with Telnyx)", description: "Connect your existing Telnyx account for SMS.", connectType: "SMS_TELNYX" },
      { id: "sms-twilio", name: "SMS (with Twilio)", description: "Connect your existing Twilio account for SMS.", connectType: "SMS_TWILIO" },
      { id: "sms-messaging-service", name: "SMS with Twilio Messaging Service", description: "Connect your Twilio Messaging Service for high volume bulk messaging. If you're not familiar with the Twilio Messaging Service, connect \"SMS (with Twilio)\" instead.", connectType: "SMS_TWILIO_MESSAGING_SERVICE" },
      { id: "sms-signalhouse", name: "SMS (with SignalHouse)", description: "Connect your existing SignalHouse account for SMS.", connectType: "SMS_SIGNALHOUSE" },
      { id: "telegram", name: "Telegram Messenger", description: "Connect Telegram messenger bot for direct & group chat messages." },
      { id: "viber", name: "Viber Messenger", description: "Connect Viber messenger bot for direct chat messages." },
      { id: "whatsapp-gupshup", name: "WhatsApp (with Gupshup)", description: "Connect Gupshup account for WhatsApp messages." },
      { id: "whatsapp-twilio", name: "WhatsApp (with Twilio)", description: "Connect Twilio account for WhatsApp messages." },
    ],
  },
  {
    id: "reviews",
    label: "Reviews",
    entries: [
      { id: "reviews-facebook", name: "Facebook", description: "Connect Facebook page for direct/messenger messages, post comments and reviews/ratings." },
      { id: "google-play", name: "Google Play", description: "Connect Google Play account for Android app reviews." },
      { id: "google-reviews", name: "Google Reviews & Questions", description: "Connect Google My Business account for reviews & questions." },
    ],
  },
  {
    id: "social",
    label: "Social networks",
    entries: [
      { id: "social-facebook", name: "Facebook", description: "Connect Facebook page for direct/messenger messages, post comments and reviews/ratings." },
    ],
  },
  {
    id: "website",
    label: "For your website",
    entries: [
      { id: "click-to-chat-sms", name: "Click to chat by Text/SMS", description: "A website plugin to convert live chat (aka web chat) to Text/SMS based conversation. (Included FREE with your SMS channel.)", free: true },
      { id: "click-to-chat-whatsapp", name: "Click to Chat by WhatsApp", description: "A website plugin to convert live chat (aka web chat) to WhatsApp based conversation. (Included FREE with your WhatsApp channel.)", free: true },
      { id: "form", name: "Form", description: "Create a form which can be placed on your website (e.g. Contact Us form)." },
    ],
  },
];

export function catalogEntry(id: string): CatalogEntry | undefined {
  for (const g of CATALOG_GROUPS) {
    const hit = g.entries.find((e) => e.id === id);
    if (hit) return hit;
  }
  return undefined;
}
