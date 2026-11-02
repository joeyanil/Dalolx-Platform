// eslint-config-next 16 ships native flat configs, so no FlatCompat bridge is needed.
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default [
  // "next lint" (Next's own CLI wrapper) auto-ignores .next/**, node_modules/**,
  // and next-env.d.ts internally — but this project's lint script is plain
  // `eslint .` (see package.json), which does NOT get that free ignore list;
  // it's baked into the CLI wrapper, not the shareable `next/core-web-vitals`
  // config itself. Without this, running `next build` even once (which
  // generates .next/) makes the very next `npm run lint` scan ~13,500
  // problems' worth of Next's own compiled/minified output and generated
  // .d.ts stubs — found by actually running `next build` then `lint` back to
  // back this session, not by inspecting this file in isolation.
  { ignores: [".next/**", ".open-next/**", ".wrangler/**", "next-env.d.ts"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // eslint-config-next 16 enables React-Compiler-era rules that flag long-standing, working patterns
      // (setState in effects for mount flags, Date.now() in server components, a deliberate full-page redirect after
      // account deletion). Kept visible as warnings; tighten them when those components are refactored.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/immutability": "warn",
      "@next/next/no-location-assign-relative-destination": "warn",
      "import/no-anonymous-default-export": "warn",
      // Underscore-prefixed names are the conventional "intentionally unused" marker (mock signatures,
      // positional placeholders). Everything else unused is still reported.
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      // Anything importing src/server/supabase/admin-client.ts outside
      // src/server/** is a security bug, not a style nit — enforce with a
      // dedicated import-boundary rule (eslint-plugin-boundaries or similar)
      // once the codebase exists to lint. [RECOMMENDATION, not yet added —
      // out of this remediation's scope, tracked for Blocker 8/CI hardening.]
    },
  },
];
