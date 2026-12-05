import { InboxView } from "@/components/inbox/inbox-view";

export function generateStaticParams() {
  // Prerender the base path; deeper paths fall back to the client router.
  return [{ id: [] }];
}

export default function Page() {
  return <InboxView status="ARCHIVED" />;
}
