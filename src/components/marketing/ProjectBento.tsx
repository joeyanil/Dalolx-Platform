import { CheckCheck, CreditCard, FileUp, MessageSquare } from "lucide-react";
import { Reveal } from "./Reveal";
import { SplitHeading } from "./SplitHeading";

/**
 * "What your project page gives you": four plain tiles, each a real feature of the client portal. No customers, numbers or
 * claims; the live version is the example window in the hero. Server component, the site's shared reveal only.
 */
const TILES = [
  { icon: CheckCheck, title: "Approve each milestone", text: "Every stage is marked ready. You approve it, or ask for changes with a note. Nothing moves on without you.", wide: true },
  { icon: MessageSquare, title: "One thread, not ten chats", text: "Ask a question on the project and the team answers there, with the history kept." },
  { icon: FileUp, title: "Files in one place", text: "Send logos, documents and references to the project, and download what we deliver." },
  { icon: CreditCard, title: "Pay your way", text: "Bank (CBE), Telebirr, USDT or Payoneer. For CBE and Telebirr, upload a screenshot of the receipt and we confirm it.", wide: true },
] as const;

export function ProjectBento() {
  return (
    <section aria-labelledby="project-bento" data-tone="sage" className="bg-pub-bg py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-6">
        <Reveal className="max-w-2xl">
          <SplitHeading as="h2" id="project-bento" className="text-3xl font-black leading-tight tracking-tight text-pub-text sm:text-5xl">What your project page gives you</SplitHeading>
          <p data-reveal className="mt-5 text-body text-pub-text-2">Once we start, you get a private page for your project. It shows where things stand and lets you act, without chasing anyone.</p>
        </Reveal>
        <Reveal className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {TILES.map(({ icon: Icon, title, text, ...rest }) => (
            <div
              key={title}
              data-reveal
              className={`group rounded-3xl border border-pub-border-strong bg-pub-surface p-7 transition-transform duration-300 hover:-translate-y-1 motion-reduce:transition-none ${"wide" in rest ? "lg:col-span-4" : "lg:col-span-2"}`}
            >
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#F26B45] text-[#16161A]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-h4 font-semibold text-pub-text">{title}</h3>
              <p className="mt-2 max-w-md text-body-sm text-pub-text-2">{text}</p>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
