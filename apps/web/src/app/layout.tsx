import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "BeMore Management",
  description: "Internal business management web application for BeMore",
  icons: {
    icon: "/bemore_logo.jpg",
    shortcut: "/bemore_logo.jpg",
    apple: "/bemore_logo.jpg",
  },
};

// Inline script to apply font size before hydration (prevents flash)
const fontSizeScript = `
(function() {
  try {
    var stored = localStorage.getItem('bemore-font-size');
    var sizes = { S: '14px', M: '16px', L: '18px' };
    if (stored && sizes[stored]) {
      document.documentElement.style.fontSize = sizes[stored];
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: fontSizeScript }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
