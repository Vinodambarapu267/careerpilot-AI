import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TruthfulApply — AI Job Application Platform",
    short_name: "TruthfulApply",
    description:
      "Discover relevant jobs, understand compatibility scores, and enhance your original DOCX resume without fabrication.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f172a",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
