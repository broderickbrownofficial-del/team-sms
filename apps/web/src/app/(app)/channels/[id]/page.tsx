import { ChannelDetail } from "./detail";

export function generateStaticParams() {
  // Placeholder only — real ids resolve via the client router + 404 fallback.
  return [{ id: 'preview' }];
}

export default function ChannelDetailPage() {
  return <ChannelDetail />;
}
