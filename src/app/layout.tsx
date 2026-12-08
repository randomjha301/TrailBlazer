import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import "./ledger.css";
import "./reporting.css";
import "./collaboration.css";

export const metadata: Metadata = {
  title: { default: "TrailBlazer", template: "%s | TrailBlazer" },
  description: "A shared place for group trip plans and expenses.",
};

export const viewport: Viewport = { viewportFit: "cover", colorScheme: "light" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
