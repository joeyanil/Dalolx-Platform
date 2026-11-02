/**
 * ALL marketing copy for the public site lives in this one file.
 *
 * To rewrite the site's words: edit the strings below — nothing else. Every page and section reads
 * from here. Read `docs/design/22_PUBLIC_SITE_COPY_BRIEF.md` first: it explains, block by block, where each
 * piece of text appears, what job it does and what it is NOT allowed to claim.
 *
 * Plain text only (no HTML). Apostrophes and quotes are fine as typed.
 * Functional UI text (form field labels, button states, error messages) is deliberately NOT here.
 */
export const SITE_DESCRIPTION =
  "Dalolx is a small studio that designs and builds software, from the first conversation and a signed contract through delivery in milestones.";

export const COPY = {
  brand: {
    tagline: "Software design & development",
    footerBlurb: "A small studio that designs and builds software. Every project starts with a signed contract and runs through one dashboard.",
  },

  home: {
    seoTitle: "Dalolx — software design & development",
    hero: {
      eyebrow: "Software design & development",
      /** Read aloud by screen readers after the big "Dalolx" wordmark (which is the page's h1). */
      srSuffix: " — software design and development",
      statement: "We build the software your business runs on, and we stay in the room while it ships.",
      /** Followed by a rotating list of real service names, e.g. "We offer Web Development". */
      offerPrefix: "We offer ",
      support:
        "Send a brief and a person reads it. If we're a fit, you get a quote and a contract before any work starts. After that, messages, files and status live in one place.",
      primaryCta: "Start a project",
      secondaryCta: "See recent work",
    },
    services: {
      eyebrow: "What we do",
      heading: "Built end to end, by one team.",
      blurb: "Each service shows whether we can take it on today.",
      browseAll: "Browse all services",
    },
    process: {
      heading: "How a project runs",
      /** Small hint before the scroll animation starts (desktop). */
      startText: "How a project runs. Scroll on.",
      /** Line revealed at the end of the scroll animation (desktop). */
      endText: "From first conversation to a product your team uses.",
      steps: [
        { n: "01", title: "Tell us the idea", description: "Send a short brief. A real person reads it and writes back to talk it through." },
        { n: "02", title: "Agree the plan", description: "You get a quote and a contract to sign before any work starts, so price and scope are settled first." },
        { n: "03", title: "Build in milestones", description: "We deliver in stages. Messages, files and status stay in one place, and you can check them whenever you like." },
      ],
    },
    work: { heading: "Recent work", viewAll: "View all" },
  },

  cta: {
    heading: "Have a project in mind?",
    body: "Tell us what you want to build. A person reads every brief.",
    button: "Tell us about it",
  },

  services: {
    seoTitle: "Services",
    seoDescription: "What Dalolx builds, with each service's current availability stated plainly.",
    hero: {
      title: "What we build, and where each service stands.",
      lead: "Some services are available now, some run through the company, some are coming soon. We say which, so you never have to guess.",
    },
    empty: {
      heading: "Our catalogue is being prepared",
      body: "In the meantime, tell us what you need to build and we'll tell you honestly whether we're the right fit.",
      button: "Start a conversation",
    },
    cta: {
      heading: "Not sure which fits?",
      body: "Describe the problem. We'll point you to the right service, or tell you plainly if it isn't us.",
    },
    detail: {
      fallbackEyebrow: "Service",
      technologiesHeading: "Technologies",
      noDescription: "Tell us what you need and we'll scope it with you.",
      comingSoonNote:
        "This service isn't accepting projects yet. You can still describe what you need and we'll tell you what we can do today.",
      comingSoonCta: "Tell us what you need",
      /** `{name}` is replaced with the service name. */
      startCta: "Start a {name} project",
      /** `{name}` is replaced with the service name. Pre-fills the contact form's message box. */
      briefPrefill: "I'm interested in: {name}. ",
      securityNotice: {
        title: "Authorised engagements only",
        body: "Security work is performed only against systems and assets you own or are explicitly authorised to test, within a written scope agreed with us before anything starts. We do not test third-party systems, and we do not accept engagements without documented authorisation from the asset owner.",
      },
    },
  },

  portfolio: {
    seoTitle: "Work",
    seoDescription: "Selected projects delivered by Dalolx, shown only with the client's agreement.",
    hero: { title: "Projects we've delivered.", lead: "Only work our clients have agreed can be shown appears here." },
    empty: {
      heading: "Case studies are on their way",
      body: "We publish a project only once the client has agreed. Until then, we're happy to talk through relevant experience directly.",
      button: "Talk to us",
    },
    detail: { eyebrow: "Case study", backLink: "All work", ctaHeading: "Want something like this?", ctaBody: "Tell us what you're building." },
  },

  about: {
    seoTitle: "About",
    seoDescription: "Dalolx is a small studio that designs and builds software end to end, and keeps clients in the loop the whole way.",
    hero: {
      title: "A small studio that stays in the room.",
      lead: "We design and build software from the first scoping conversation through delivery, and we keep you updated without making you book a status call.",
    },
    principles: [
      { title: "One place for everything", body: "Every project runs through the same dashboard our clients use. Messages, files, milestones and status sit in one thread." },
      { title: "Scope agreed up front", body: "You see a quote and a contract before work starts, so price and deliverables are settled before anyone writes code." },
      { title: "Milestone by milestone", body: "Work ships in stages you can review, so you're never waiting for a big reveal at the end." },
    ],
    teamHeading: "The team",
  },

  contact: {
    seoTitle: "Contact",
    seoDescription: "Send Dalolx a project brief. A person reads every one and replies with next steps.",
    hero: { title: "Tell us what you want to build.", lead: "No account needed to start. Send a brief and we'll take it from there." },
    nextStepsHeading: "What happens next",
    nextSteps: [
      "We read your brief and reply to talk it through.",
      "If it's a fit, you receive a quote and contract to review.",
      "Once signed, work starts and you track it in your dashboard.",
    ],
    emailPrompt: "Prefer email?",
  },

  legal: {
    seoTitle: "Legal",
    seoDescription: "Dalolx terms, policies and agreements.",
    hero: { eyebrow: "Legal", title: "Terms & policies.", lead: "The documents that govern working with Dalolx." },
    /** Shown on a legal page whose text the owner has not published yet. */
    notPublished: "This document is being finalized and will be published here before launch. Contact us if you have questions in the meantime.",
  },

  notFound: {
    heading: "We can't find that page.",
    body: "It may have moved, or the link may be wrong. Here are a few good places to go instead.",
  },
} as const;

/** Tiny `{name}` template filler for the few strings that need a value. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}
