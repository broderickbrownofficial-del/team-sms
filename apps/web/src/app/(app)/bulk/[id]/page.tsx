export function generateStaticParams() {
  // Placeholder only — real ids resolve via the client router + 404 fallback.
  return [{ id: 'preview' }];
}

import { CampaignDetail } from "@/components/bulk/campaign-detail";

export default function CampaignDetailPage() {
  return <CampaignDetail />;
}
