import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Fade } from "@/components/foundations/motion/Fade";
import { FadeSlide } from "@/components/foundations/motion/FadeSlide";

afterEach(() => cleanup());

function mockReducedMotion(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

describe("Fade", () => {
  it("renders children", () => {
    mockReducedMotion(false);
    render(<Fade>hello</Fade>);
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("disables transition entirely under prefers-reduced-motion (functional behavior must not depend on animation)", () => {
    mockReducedMotion(true);
    render(<Fade show>reduced content</Fade>);
    const el = screen.getByText("reduced content");
    expect(el.style.transition).toBe("none");
    expect(el.style.opacity).toBe("1");
  });
});

describe("FadeSlide", () => {
  it("renders children and respects reduced motion (no transform, no transition)", () => {
    mockReducedMotion(true);
    render(<FadeSlide show>content</FadeSlide>);
    const el = screen.getByText("content");
    expect(el.style.transform).toBe("none");
    expect(el.style.transition).toBe("none");
  });

  it("hides content (opacity 0) when show=false", () => {
    mockReducedMotion(true);
    render(<FadeSlide show={false}>hidden</FadeSlide>);
    const el = screen.getByText("hidden");
    expect(el.style.opacity).toBe("0");
  });
});
