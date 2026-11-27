"use client";

import dynamic from "next/dynamic";
import { Code2, Network } from "lucide-react";
import type { OrbitStackItem } from "./source/OrbitCardStack";
import { useMounted } from "@/hooks/useMounted";
import { Reveal } from "./Reveal";
import type { PublicTeamMember } from "@/server/public/content";

const OrbitCardStack = dynamic(() => import("./source/OrbitCardStack").then((m) => m.OrbitCardStack), { ssr: false });

/**
 * About-page team. Real `team_members` rows only. Server HTML / no-JS = a plain list
 * (indexable); after mount, OrbitCardStack takes over — it positions cards with inline
 * transforms, which the CSP only permits once the client is running.
 */
function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
}

export function TeamStack({ team }: { team: PublicTeamMember[] }) {
  const mounted = useMounted();
  if (team.length === 0) return null;

  // One to three people: equal, static cards. The orbit stack always lifts one card to the front, which would
  // read as a ranking between founders, so it is only used for larger teams.
  if (!mounted || team.length <= 3) {
    return (
      <Reveal as="ul" className={`grid gap-6 ${team.length === 1 ? "max-w-md" : team.length === 2 ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
        {team.map((m) => m.department ? (
          // Monogram card: the initials are the name. Identical for every founder (no ranking, no bigger photo).
          <li key={m.id} data-reveal className="flex flex-col rounded-2xl border border-white/10 bg-[#202024] p-7 text-[#F6F4EF] transition-colors duration-200 hover:border-[#F26B45]/30 sm:p-8">
            <h3 className="text-4xl font-bold tracking-tight sm:text-5xl">{m.name}</h3>
            {m.title && <p className="mt-6 text-xl font-bold">{m.title}</p>}
            <p className="mt-3 flex items-center gap-2.5 text-sm font-medium uppercase tracking-wide text-[#B9B7B0]">
              {m.icon === "network" ? <Network className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
              {m.department}
            </p>
            {m.bio && <p className="mt-4 text-body-sm leading-relaxed text-[#B9B7B0]">{m.bio}</p>}
            {m.leads && m.leads.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-2" aria-label={`${m.title ?? m.name} is responsible for`}>
                {m.leads.map((l) => <li key={l} className="rounded-full border border-white/10 bg-[#16161A] px-3.5 py-1.5 text-caption font-medium text-[#F6F4EF]">{l}</li>)}
              </ul>
            )}
          </li>
        ) : (
          <li key={m.id} data-reveal className="flex flex-col rounded-2xl border border-white/10 bg-[#202024] p-7 text-[#F6F4EF] sm:p-8">
            {m.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- optional founder photo served from /public
              <img src={m.photo} alt="" width={72} height={72} className="h-[72px] w-[72px] rounded-full object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-[#F26B45]/40 bg-[#16161A] text-xl font-bold text-[#F26B45]">
                {initials(m.name)}
              </span>
            )}
            <h3 className="mt-6 text-2xl font-bold tracking-tight">{m.name}</h3>
            {m.title && <p className="mt-1 text-body-sm font-medium text-[#FFC4B0]">{m.title}</p>}
            {m.bio && <p className="mt-4 text-body-sm leading-relaxed text-[#B9B7B0]">{m.bio}</p>}
          </li>
        ))}
      </Reveal>
    );
  }

  const items: OrbitStackItem[] = team.map((m) => ({
    name: m.name,
    role: m.title ?? "Team",
    description: m.bio ?? "",
    initials: initials(m.name),
    ...(m.photo ? { image: m.photo } : {}),
  }));
  return <OrbitCardStack items={items} defaultActiveIndex={Math.floor((items.length - 1) / 2)} />;
}
