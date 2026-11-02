import { fileURLToPath } from "node:url";
import path from "node:path";
import { FlatCompat } from "@eslint/eslintrc";

// eslint-config-next is published in the legacy .eslintrc-extends format,
// not natively as a flat config — confirmed by inspecting its own index.js
// during Blocker 4 remediation (it uses @rushstack/eslint-patch internally,
// which only makes sense in that legacy resolution model). FlatCompat is
// the bridge Next.js's own documentation specifies for flat-config projects;
// a direct `import next from "eslint-config-next"` (the original, broken
// version of this file) resolves to a CommonJS module object, not a usable
// flat-config array, which is what was actually causing `npm run lint` to
// fail before this fix.
const compat = new FlatCompat({
  baseDirectory: path.dirname(fileURLToPath(import.meta.url)),
});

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
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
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
