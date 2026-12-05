import { ContactsView } from "@/components/contacts/contacts-view";

export function generateStaticParams() {
  // Prerender the base path; deeper paths fall back to the client router.
  return [{ path: [] }];
}

export default function Page() {
  return <ContactsView />;
}
