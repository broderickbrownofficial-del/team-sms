import ChannelConnectForm from "./form";

export function generateStaticParams() {
  // Placeholder only — real ids resolve via the client router + 404 fallback.
  return [{ type: 'preview' }];
}

export default function ChannelConnectFormPage() {
  return <ChannelConnectForm />;
}
