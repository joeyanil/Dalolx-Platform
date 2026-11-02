import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement window.matchMedia — mock it once globally here so
// every component test that uses usePrefersReducedMotion() works without each
// test file having to mock it manually. Default: reduced motion OFF (matches
// the majority of test scenarios; tests that care about reduced-motion
// explicitly override this via vi.fn() in the test body).
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});
