import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PublicThemeShell } from "@/components/marketing/ThemeProvider";
import { QuickBriefLoader } from "@/components/marketing/QuickBriefLoader";
import { ScrollAtmosphere } from "@/components/marketing/ScrollAtmosphere";
import { ScrollTriggerSync } from "@/components/marketing/ScrollTriggerSync";
import { hasPublicWork } from "@/server/public/content";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const hasWork = await hasPublicWork();
  return (
    <PublicThemeShell className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#F26B45] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[#16161A]"
      >
        Skip to content
      </a>
      <PublicHeader hasWork={hasWork} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <PublicFooter hasWork={hasWork} />
      <QuickBriefLoader />
      <ScrollTriggerSync />
      <ScrollAtmosphere />
    </PublicThemeShell>
  );
}
