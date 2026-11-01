import type { Metadata } from "next";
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
          <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10">
            <MobileNav />
            <ActiveMatterBanner />
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
