import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { Figtree, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/providers";
import { INSTALL_CAPTURE } from "@/lib/pwa/capture";
import { STORAGE_MIGRATION } from "@/lib/storage-migration";
import "./globals.css";

const sans = Figtree({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Pebble", template: "%s · Pebble" },
  description: "A calm planner for your days, weeks and projects.",
  applicationName: "Pebble",
  appleWebApp: { capable: true, title: "Pebble", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#1c1a18" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        {/* Before the app reads browser storage: carry settings over from the old name. */}
        <script dangerouslySetInnerHTML={{ __html: STORAGE_MIGRATION }} />
        {/* Keep the browser's install prompt for "Install Pebble". */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE }} />
      </head>
      <body className="min-h-full">
        <NextIntlClientProvider>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
