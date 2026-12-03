import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Team SMS",
  description: "Private team SMS inbox and campaigns",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
