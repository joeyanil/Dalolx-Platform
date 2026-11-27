/**
 * Ported from the supplied OrbitCardStack source. Stack/orbit geometry, hover +
 * focus + keyboard activation and the arrow-key roving are unchanged. Dalolx
 * adjustments: framer-motion -> "motion/react", "@/lib/utils" -> "@/lib/cn",
 * ivory/gold palette, phone-fit spread, and the fabricated default team removed.
 * The footer "stat" only renders when a real value is supplied.
 *
 * USAGE: About page team, fed by public `team_members` rows. Client-only via
 * TeamStack (CSP: this component positions cards with inline transforms).
 */
"use client";

import { cn } from "@/lib/cn";
import { ArrowUpRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import {
  type CSSProperties,
  type FocusEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export interface OrbitStackItem {
  name: string;
  role: string;
  description: string;
  accent?: string;
  initials?: string;
  stat?: string;
  image?: string;
}

interface OrbitCardStackProps {
  items?: OrbitStackItem[];
  className?: string;
  cardClassName?: string;
  defaultActiveIndex?: number;
  spread?: number;
  lift?: number;
  onActiveChange?: (item: OrbitStackItem, index: number) => void;
}

// NOTE: the supplied source shipped placeholder people as defaults. Removed —
// 10_PUBLIC_SITE_SEO_PORTFOLIO.md §4: no fabricated people, clients or expertise, ever.

function inRange(index: number, length: number) {
  return Math.min(Math.max(0, index), Math.max(0, length - 1));
}

function initialsFor(item: OrbitStackItem) {
  return (
    item.initials ??
    item.name
      .split(/\s+/)
      .map((part) => part.at(0))
      .join("")
      .slice(0, 2)
      .toUpperCase()
  );
}

function Portrait({ item }: { item: OrbitStackItem }) {
  const initials = initialsFor(item);
  const shared =
    "relative flex aspect-[1.36] w-full overflow-hidden rounded-[1.45rem] border border-black/[0.08] bg-black/[0.045]";

  if (item.image) {
    return (
      <div className={shared}>
        {/* eslint-disable-next-line @next/next/no-img-element -- public team photo, dimensions come from the aspect-ratio box */}
        <img
          src={item.image}
          alt={item.name}
          className="h-full w-full object-cover"
        />
        <span className="absolute bottom-4 right-4 rounded-full bg-[#16161A] px-3 py-1 text-xs font-semibold tracking-[0.18em] text-white">
          {initials}
        </span>
      </div>
    );
  }

  return (
    <div
      className={shared}
      style={{ "--portrait-accent": item.accent ?? "#F26B45" } as CSSProperties}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_22%_20%,var(--portrait-accent),transparent_24%),radial-gradient(circle_at_85%_72%,rgba(255,255,255,0.5),transparent_28%)] opacity-45" />
      <div className="absolute inset-x-8 bottom-0 h-[72%] rounded-t-[999px] border-2 border-[#16161A] bg-[#F6F8FC]" />
      <div className="absolute left-1/2 top-[22%] size-24 -translate-x-1/2 rounded-[45%_55%_48%_52%] border-2 border-[#16161A] bg-[#F6F8FC]">
        <span className="absolute left-[27%] top-[34%] size-2 rounded-full bg-[#16161A]" />
        <span className="absolute right-[27%] top-[34%] size-2 rounded-full bg-[#16161A]" />
        <span className="absolute left-1/2 top-[52%] h-6 w-4 -translate-x-1/2 rounded-b-full border-b-2 border-[#16161A]" />
        <span
          className="absolute -top-5 left-1/2 h-9 w-24 -translate-x-1/2 rounded-t-full border-2 border-b-0 border-[#16161A]"
          style={{ backgroundColor: item.accent ?? "#F26B45" }}
        />
      </div>
      <span className="absolute bottom-4 right-4 rounded-full bg-[#16161A] px-3 py-1 text-xs font-semibold tracking-[0.18em] text-white">
        {initials}
      </span>
    </div>
  );
}

export function OrbitCardStack({
  items = [],
  className,
  cardClassName,
  defaultActiveIndex = 2,
  spread = 168,
  lift = 34,
  onActiveChange,
}: OrbitCardStackProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const cards = items;
  const restingIndex = inRange(defaultActiveIndex, cards.length);
  const [activeIndex, setActiveIndex] = useState(restingIndex);
  const [open, setOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const midpoint = (cards.length - 1) / 2;

  // Dalolx: the supplied fixed `spread` overflows a 375px phone; fit it to the stage.
  const [stageWidth, setStageWidth] = useState(0);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setStageWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const cardWidth = stageWidth ? Math.min(stageWidth * 0.78, 336) : 336;
  const fitSpread =
    stageWidth && midpoint > 0 ? Math.max(18, Math.min(spread, (stageWidth / 2 - cardWidth / 2 - 8) / midpoint)) : spread;

  const layouts = useMemo(
    () =>
      cards.map((_, index) => {
        const orbit = index - midpoint;
        const stack = index - restingIndex;
        return {
          open: {
            x: orbit * fitSpread,
            y: Math.abs(orbit) * 30 + Math.max(0, Math.abs(orbit) - 1) * 10,
            rotation: orbit * 8.5,
          },
          closed: {
            x: stack * 10,
            y: Math.abs(stack) * 5,
            rotation: stack * 2.8,
          },
        };
      }),
    [cards, midpoint, restingIndex, fitSpread],
  );

  if (cards.length === 0) return null;

  const activate = (index: number) => {
    const next = inRange(index, cards.length);
    setOpen(true);
    setActiveIndex(next);
    onActiveChange?.(cards[next]!, next);
  };
  const close = () => {
    setOpen(false);
    setActiveIndex(restingIndex);
  };
  const leaveFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  };

  return (
    <div
      className={cn(
        "relative flex min-h-full w-full items-center justify-center overflow-hidden p-8",
        className,
      )}
    >
      <div
        ref={stageRef}
        className="relative h-[470px] w-full max-w-[980px]"
        onMouseLeave={close}
        onBlur={leaveFocus}
        role="list"
        aria-label="Dalolx team"
      >
        {cards.map((item, index) => {
          const position = open ? layouts[index]!.open : layouts[index]!.closed;
          const active = index === activeIndex;
          const style: CSSProperties = {
            zIndex: active ? 80 : 50 - Math.abs(index - activeIndex),
            transform: `translate(calc(-50% + ${position.x}px), calc(-50% + ${
              position.y - (open && active ? lift : 0)
            }px)) rotate(${position.rotation}deg) scale(${open ? 0.985 : 0.97})`,
            transitionDuration: reduceMotion ? "0ms" : "420ms",
          };

          return (
            <article
              key={`${item.name}-${index}`}
              role="listitem"
              tabIndex={0}
              aria-current={active ? "true" : undefined}
              className={cn(
                "absolute left-1/2 top-1/2 w-[min(78vw,21rem)] origin-bottom cursor-pointer rounded-[1.9rem] border border-black/10 bg-[#F6F4EF] p-4 text-[#16161A] outline-none",
                "transition-[transform] ease-[cubic-bezier(.2,.8,.2,1)] focus-visible:ring-2 focus-visible:ring-[#16161A]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#16161A]",
                cardClassName,
              )}
              style={style}
              onMouseEnter={() => activate(index)}
              onFocus={() => activate(index)}
              onClick={() => activate(index)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                  event.preventDefault();
                  const next = (index + 1) % cards.length;
                  activate(next);
                  stageRef.current
                    ?.querySelectorAll<HTMLElement>("[role=listitem]")
                    [next]?.focus();
                }
                if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const next = (index - 1 + cards.length) % cards.length;
                  activate(next);
                  stageRef.current
                    ?.querySelectorAll<HTMLElement>("[role=listitem]")
                    [next]?.focus();
                }
                if (event.key === "Escape") {
                  event.currentTarget.blur();
                  close();
                }
              }}
            >
              <div className="relative">
                <Portrait item={item} />
                <span className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-[#16161A] text-white shadow-lg shadow-black/20">
                  <ArrowUpRight className="size-4" aria-hidden />
                </span>
              </div>
              <div className="px-2 pb-2 pt-6">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-[#4B556C]">
                  {item.role}
                </p>
                <h3 className="mt-2 text-[2rem] font-semibold leading-none tracking-[-0.04em] text-[#16161A]">
                  {item.name}
                </h3>
                <p className="mt-4 max-w-[17rem] text-[0.98rem] font-medium leading-[1.42] tracking-[-0.01em] text-[#1B2236]">
                  {item.description}
                </p>
                {item.stat && (
                  <div className="mt-5 border-t border-black/10 pt-4 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-[#4B556C]">
                    {item.stat}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
