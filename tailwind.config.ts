import type { Config } from "tailwindcss";

// Every value below is transcribed exactly from 16_DESIGN_SYSTEM.md §1-4 (v1.1).
// Do NOT hand-pick new hex values in component code — extend this file instead,
// per 20_UI_IMPLEMENTATION_GUIDE.md §2: "pick one approach and use it everywhere."
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Dalolx "Convergence X" brand (Phase 12). Values come from src/lib/brand.ts and are contrast-checked by
        // tests/unit/brand/contrast.test.ts. Light theme: obsidian actions, deep-blue text accents (cyan is unreadable on white).
        // Dark theme (the brand's native surface): cyan actions with obsidian text.
        action: {
          DEFAULT: "#0B0E17",
          hover: "#1B2236",
          active: "#05070C",
          dark: "#5CE3FC",
          "dark-hover": "#7FEBFD",
          "dark-active": "#3FD2EE",
        },
        accent: { DEFAULT: "#5A7BFF", dark: "#5CE3FC" },
        "accent-text": { DEFAULT: "#3F4FE0", dark: "#5CE3FC" },
        background: { DEFAULT: "#F6F8FC", dark: "#0B0E17" },
        surface: {
          DEFAULT: "#FFFFFF",
          raised: "#FFFFFF",
          dark: "#121726",
          "dark-raised": "#181E31",
          "dark-elevated": "#1F2740",
        },
        text: {
          primary: "#0B0E17",
          secondary: "#4B556C",
          tertiary: "#66708A",
          disabled: "#AEB6C7",
          "primary-dark": "#F4F7FC",
          "secondary-dark": "#AAB4CC",
          "tertiary-dark": "#8793AE",
          "disabled-dark": "#5A6684",
        },
        border: {
          subtle: "#E3E8F2",
          strong: "#C9D1E2",
          "subtle-dark": "#1F2740",
          "strong-dark": "#36425F",
        },
        success: { DEFAULT: "#1F7A4A", dark: "#4CD08A" },
        warning: { DEFAULT: "#9A5B12", dark: "#F2B04A" },
        error: { DEFAULT: "#C0392B", dark: "#FF7A6B" },
        info: { DEFAULT: "#3B5FB5", dark: "#8FA6FF" },
        // Brand palette for decorative use (gradients, glows, illustrations). NEVER for body text.
        brand: { cyan: "#5CE3FC", blue: "#5A7BFF", violet: "#7B4DFF", magenta: "#EE48BB", obsidian: "#0B0E17", ice: "#F4F7FC" },
        // Signed-in "clay" layer (values live in globals.css as .dash variables; light and dark).
        dash: {
          bg: "rgb(var(--d-bg) / <alpha-value>)", card: "rgb(var(--d-card) / <alpha-value>)", soft: "rgb(var(--d-soft) / <alpha-value>)", well: "rgb(var(--d-well) / <alpha-value>)",
          text: "rgb(var(--d-text) / <alpha-value>)", "text-2": "rgb(var(--d-text-2) / <alpha-value>)", "text-3": "rgb(var(--d-text-3) / <alpha-value>)",
          line: "rgb(var(--d-line) / <alpha-value>)", accent: "rgb(var(--d-accent) / <alpha-value>)", "accent-ink": "rgb(var(--d-accent-ink) / <alpha-value>)",
          good: "rgb(var(--d-good) / <alpha-value>)", warn: "rgb(var(--d-warn) / <alpha-value>)", crit: "rgb(var(--d-crit) / <alpha-value>)",
        },
        // Phase 10 — public-site theme tokens (values live in globals.css as .public-site variables).
        pub: {
          bg: "rgb(var(--pub-bg) / <alpha-value>)",
          surface: "rgb(var(--pub-surface) / <alpha-value>)",
          text: "rgb(var(--pub-text) / <alpha-value>)",
          "text-2": "rgb(var(--pub-text-2) / <alpha-value>)",
          "text-3": "rgb(var(--pub-text-3) / <alpha-value>)",
          border: "rgb(var(--pub-border) / <alpha-value>)",
          "border-strong": "rgb(var(--pub-border-strong) / <alpha-value>)",
          accent: "rgb(var(--pub-accent) / <alpha-value>)",
          "accent-text": "rgb(var(--pub-accent-text) / <alpha-value>)",
          action: "rgb(var(--pub-action) / <alpha-value>)",
          "action-hover": "rgb(var(--pub-action-hover) / <alpha-value>)",
          "on-action": "rgb(var(--pub-on-action) / <alpha-value>)",
          error: "rgb(var(--pub-error) / <alpha-value>)",
          success: "rgb(var(--pub-success) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "var(--font-ethiopic)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
      fontSize: {
        display: ["48px", { lineHeight: "1.2" }],
        "display-sm": ["32px", { lineHeight: "1.2" }],
        h1: ["36px", { lineHeight: "1.2" }],
        "h1-sm": ["28px", { lineHeight: "1.2" }],
        h2: ["28px", { lineHeight: "1.2" }],
        "h2-sm": ["22px", { lineHeight: "1.2" }],
        h3: ["22px", { lineHeight: "1.2" }],
        "h3-sm": ["18px", { lineHeight: "1.2" }],
        h4: ["18px", { lineHeight: "1.2" }],
        "h4-sm": ["16px", { lineHeight: "1.2" }],
        body: ["16px", { lineHeight: "1.55" }],
        "body-sm": ["15px", { lineHeight: "1.55" }],
        caption: ["13px", { lineHeight: "1.55" }],
        label: ["14px", { lineHeight: "1.55" }],
      },
      spacing: {
        // base unit 4px, space-1..space-12 per 16 §3 (Tailwind's default scale already
        // matches this 4px base — extend only the named density tokens below)
        "density-comfortable": "24px",
        "density-compact": "16px",
      },
      screens: {
        // 16 §4 — [RECOMMENDATION, pending validation against 18_UI_SCREEN_SPEC.md]
        sm: "640px",
        lg: "1024px",
      },
    },
  },
  plugins: [],
};

export default config;
