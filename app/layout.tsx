import type { Metadata } from "next";
// Inter, self-hosted from the npm package (weight and optical-size axes); nothing is fetched at runtime.
import "@fontsource-variable/inter/opsz.css";
import "./globals.css";
import { MobileNav, Sidebar } from "@/components/navigation/Sidebar";
import { ActiveMatterBanner } from "@/components/layout/WorkspaceBanner";

export const metadata: Metadata = {
  title: { default: "AI Governance Lab", template: "%s · AI Governance Lab" },
  description: "Local-first study, research and applied compliance environment for AI regulation, policy and governance.",
};

// Every page reads the local SQLite database at request time.
export const dynamic = "force-dynamic";

// Applies the saved theme before first paint to avoid a flash of the wrong theme.
const themeScript = `try{var t=localStorage.getItem('aigl-theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 btn">
          Skip to content
        </a>
        <div className="flex min-h-screen">
          <Sidebar />
          <div className="min-w-0 flex-1">
            <MobileNav />
            <main id="main" className="mx-auto max-w-[1440px] px-4 pt-5 pb-16 sm:px-6 md:px-8 md:pt-8 xl:px-10">
              <ActiveMatterBanner />
              {children}
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
