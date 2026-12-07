import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { OfflineShellRegistrar } from "@/components/providers/OfflineShellRegistrar";
import { ServiceWorkerUpdateBanner } from "@/components/pwa/ServiceWorkerUpdateBanner";
import { UserSessionProvider } from "@/components/auth/UserSessionProvider";
import { TooltipProvider } from "@/components/ui/tooltip";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  applicationName: "Memora",
  title: {
    default: "Memora — Personal Journal",
    template: "%s · Memora",
  },
  description:
    "A calm, private, offline-first digital notebook for personal reflection and trusted shared timelines.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Memora",
  },
  icons: {
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#315B4C" },
    { media: "(prefers-color-scheme: dark)", color: "#191E1B" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "h-full antialiased",
        inter.variable,
        newsreader.variable,
        "font-sans"
      )}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          <UserSessionProvider>
            <OfflineShellRegistrar />
            <TooltipProvider delay={200}>{children}</TooltipProvider>
            <ServiceWorkerUpdateBanner />
          </UserSessionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
