import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/AppShell";
import { AppStateProvider } from "@/lib/client/AppState";
import "./globals.css";

export const metadata: Metadata = {
  title: "LIFTER Editorial",
  description: "ニュースと調査を読み、自分の言葉でXに発信するための編集画面",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F5F6F8",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <AppStateProvider>
          <AppShell>{children}</AppShell>
        </AppStateProvider>
      </body>
    </html>
  );
}
