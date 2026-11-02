// Vitest-only stand-in for the "server-only" package. That package's real
// entry point unconditionally throws (it's a webpack-bundler trick that
// only fires when something server-only gets pulled into a browser
// bundle) — under plain Node/vitest there is no such bundling boundary to
// police, so the throw is a false positive that would otherwise make every
// file marked `import "server-only"` permanently untestable here, not just
// the ones that actually reach into the browser. Aliased in vitest.config.ts.
export {};
