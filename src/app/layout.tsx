import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";
import AuthProvider from "@/components/AuthProvider";
import { TEAM_NUMBER, LEAGUE_NAME, SEASON_LABEL, LOCATION } from "@/lib/constants";
import { Analytics } from '@vercel/analytics/next';

// Self-hosted at build time (no runtime network fetch), so it stays fast on pit
// wifi. `swap` keeps text visible while the font loads, and the system stack is
// the fallback.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000"),
  title: {
    default: `Team ${TEAM_NUMBER} · ${SEASON_LABEL}`,
    template: `%s · Team ${TEAM_NUMBER}`,
  },
  description: `Season tracker for FIRST Tech Challenge team ${TEAM_NUMBER} of the ${LEAGUE_NAME}, ${LOCATION}. OPR, matches, advancement, league standings and more.`,
  applicationName: `Team ${TEAM_NUMBER} Tracker`,
  openGraph: {
    title: `Team ${TEAM_NUMBER} · ${SEASON_LABEL}`,
    description: `Live stats, league standings, and advancement tracking for FTC team ${TEAM_NUMBER}.`,
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#090b11",
  width: "device-width",
  initialScale: 1,
};

// Set the theme before paint to avoid a flash of the wrong mode.
const themeInit = `(function(){try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;

// System stack as the fallback behind Inter.
const fontStack =
  'var(--font-inter), -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={inter.variable}
      style={{ ["--font-sans" as any]: fontStack }}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body style={{ fontFamily: "var(--font-sans)" }}>
        <AuthProvider>
        <Nav />
        <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 py-8 text-xs text-[var(--text-faint)]">
          <div className="border-t pt-5">
            <p>
              Team {TEAM_NUMBER} · {LEAGUE_NAME} · {SEASON_LABEL}
            </p>
            <p className="mt-1">
              Data from{" "}
              <a className="underline hover:text-[var(--accent)]" href="https://ftcscout.org">
                FTCScout
              </a>{" "}
              and the{" "}
              <a
                className="underline hover:text-[var(--accent)]"
                href="https://ftc-events.firstinspires.org"
              >
                official FIRST API
              </a>
              . Not affiliated with FIRST. These stats are unofficial, so check anything important
              against the official results.
            </p>
          </div>
        </footer>
        <Analytics />
        </AuthProvider>
      </body>
    </html>
  );
}
