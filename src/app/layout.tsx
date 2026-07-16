import type { Metadata } from "next";
import "./globals.css";

// Note: intentionally not using next/font/google here — that fetches font
// files from Google's CDN at build time, which needs network access this
// sandbox doesn't have. System font stacks (set in globals.css) avoid that
// build-time network dependency entirely; swap back to next/font in your own
// environment if you want a webfont.

export const metadata: Metadata = {
  title: "Sign Language Avatar",
  description: "Text-to-sign 3D avatar prototype",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
