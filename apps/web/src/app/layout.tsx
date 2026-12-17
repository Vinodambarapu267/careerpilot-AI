import type { Metadata } from "next";
import "./globals.css";

const siteUrl = process.env.WEB_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "TruthfulApply — AI Job Application Platform",
    template: "%s | TruthfulApply",
  },
  description:
    "Upload your resume once. Discover relevant jobs. Understand why they match. Enhance your original DOCX resume without fabrication.",
  openGraph: {
    type: "website",
    title: "TruthfulApply — AI Job Application Platform",
    description:
      "Explainable job compatibility scoring, OOXML-preserving resume enhancement, and assisted employer portal applications.",
    url: siteUrl,
    siteName: "TruthfulApply",
  },
  twitter: {
    card: "summary",
    title: "TruthfulApply — AI Job Application Platform",
    description:
      "Explainable job matching and truthful OOXML-preserving resume enhancement.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
