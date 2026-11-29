import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// SUIT Variable (SIL OFL 1.1, app/fonts/SUIT-LICENSE.txt) — DESIGN.md 「글꼴」
const suit = localFont({
  src: "./fonts/SUIT-Variable.woff2",
  weight: "100 900",
  variable: "--font-suit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "아리랑",
  description: "흩어진 동아리 운영을 한곳에, 실행은 확인 후에.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${suit.variable} h-full`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
