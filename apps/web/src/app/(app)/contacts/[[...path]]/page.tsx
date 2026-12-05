import { ContactsView } from "@/components/contacts/contacts-view";

export function generateStaticParams() {
  // Prerender the base path plus the list/segment pages (pages mode uses
  // query strings on these real files); deeper paths fall back to the client.
  return [{ path: [] }, { path: ["lists"] }, { path: ["segments"] }];
}

export default function Page() {
  return <ContactsView />;
}
