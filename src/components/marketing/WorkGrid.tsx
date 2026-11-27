"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Reveal } from "./Reveal";
import { getPortfolioImage } from "@/content/portfolio-images";
import type { PublicPortfolioProject } from "@/server/public/content";

/**
 * Portfolio cards. The cover is the case study's first uploaded image, served from our own origin
 * (/api/public-media/:id — the R2 bucket stays private and the CSP stays img-src 'self'). With no uploaded
 * image it falls back to a static cover from content/portfolio-images, and otherwise to a typographic
 * monogram — inventing screenshots would break the no-fabrication rule.
 */
export function WorkGrid({ projects, columns = 3 }: { projects: PublicPortfolioProject[]; columns?: 2 | 3 }) {
  return (
    <Reveal as="ul" className={`grid gap-6 sm:grid-cols-2 ${columns === 3 ? "lg:grid-cols-3" : ""}`}>
      {projects.map((p) => {
        const cover = p.media[0];
        const image = cover ? { src: cover.src, alt: cover.alt, illustrative: false } : getPortfolioImage(p.slug);
        return (
        <li key={p.id} data-reveal>
          <Link href={`/portfolio/${p.slug}`} className="group block cursor-pointer focus-visible:outline-offset-4">
            <div className="relative flex aspect-[4/3] items-end overflow-hidden rounded-2xl border border-pub-border bg-[#16161A] p-5 transition-colors group-hover:border-pub-accent">
              {image ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element -- static file from /public, size fixed by the aspect box */}
                  <img src={image.src} alt={image.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                  {image.illustrative && <span className="relative rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-[#F6F4EF]">Illustrative cover art</span>}
                </>
              ) : (
                <>
                  <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_10%,rgba(242,107,69,0.35),transparent_55%)] transition-transform duration-500 group-hover:scale-110" />
                  <span aria-hidden="true" className="relative text-7xl font-black leading-none text-[#F26B45]/90">{p.title.trim().charAt(0).toUpperCase()}</span>
                </>
              )}
              <ArrowUpRight className="absolute right-4 top-4 h-5 w-5 text-[#F6F4EF]/70 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-h4 font-semibold text-pub-text">{p.title}</h3>
            {p.summary && <p className="mt-1 line-clamp-3 text-body-sm text-pub-text-2">{p.summary}</p>}
          </Link>
        </li>
        );
      })}
    </Reveal>
  );
}
