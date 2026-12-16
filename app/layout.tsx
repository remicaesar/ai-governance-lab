import type { Metadata } from "next";
// Inter, self-hosted from the npm package (weight and optical-size axes); nothing is fetched at runtime.
import "@fontsource-variable/inter/opsz.css";
import "./globals.css";
import { MobileNav, QuickFindShell, Sidebar, TopBar } from "@/components/navigation/Sidebar";
import { ActiveMatterBanner } from "@/components/layout/WorkspaceBanner";
import { DemoBanner } from "@/components/layout/DemoBanner";
import { hostedState } from "@/lib/hosted/server";

export const metadata: Metadata = {
  title: { default: "AI Governance Lab", template: "%s · AI Governance Lab" },
  description: "Local-first study, research and applied compliance environment for AI regulation, policy and governance.",
};

// Every page reads the local SQLite database at request time.
export const dynamic = "force-dynamic";

// Applies the saved theme before first paint to avoid a flash of the wrong theme.
const themeScript = `try{var t=localStorage.getItem('aigl-theme');if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const hosted = await hostedState();
  // Hosted demo without a session: only the login page gets this far (proxy.ts), and it gets no navigation or workspace details.
  if (hosted.hosted && !hosted.authed) {
    return (
      <html lang="en" suppressHydrationWarning>
        <head>
          <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        </head>
        <body>
          <main id="main" className="mx-auto max-w-[1440px] px-4 pt-5 pb-16 sm:px-6 md:px-8 md:pt-8">
            <DemoBanner showLogout={false} />
            {children}
          </main>
        </body>
      </html>
    );
  }
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 btn">
          Skip to content
        </a>
        <div aria-hidden="true" className="ambient" />
        <div className="flex min-h-screen">
          <Sidebar />
          <QuickFindShell>
            <div className="min-w-0 flex-1">
              <MobileNav />
              <TopBar />
              <main id="main" className="mx-auto max-w-[1440px] px-4 pt-6 pb-28 sm:px-6 md:px-8 md:pt-10 lg:pb-16 xl:px-10">
                {hosted.hosted ? <DemoBanner showLogout /> : null}
                <ActiveMatterBanner />
                {children}
              </main>
            </div>
          </QuickFindShell>
        </div>
      </body>
    </html>
  );
}
