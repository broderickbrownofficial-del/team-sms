import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { MotionProvider, PreviewBanner } from "@sms/ui";
import { ErrorReporter } from "./error-reporter";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Team SMS",
  description: "Private team SMS inbox and campaigns",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
      <body>
        <ErrorReporter />
        <PreviewBanner />
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
