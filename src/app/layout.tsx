import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Kitchen platform", description: "Recipes, production planning and ordering" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;700&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
