import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PublicThemeShell } from "@/components/marketing/ThemeProvider";
import { QuickBriefLoader } from "@/components/marketing/QuickBriefLoader";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <PublicThemeShell className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#5CE3FC] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-[#0B0E17]"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <PublicFooter />
      <QuickBriefLoader />
    </PublicThemeShell>
  );
}
