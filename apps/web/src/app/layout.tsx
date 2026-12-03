import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { GlobalWakeNotice } from "@/components/wake/WakeNotice";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono" });

export const metadata: Metadata = {
  title: "SyncSpace",
  description: "Real-time collaborative workspace",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-canvas font-sans text-ui-base text-text antialiased">
        <ToastProvider>
          <SessionProvider>{children}</SessionProvider>
          <Suspense>
            <GlobalWakeNotice />
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
