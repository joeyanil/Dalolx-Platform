"use client";

import * as React from "react";

/**
 * NOT in the supplied source pack — SilkAurora imports it from
 * "@/components/ui/webgl-error-boundary" but that file wasn't included, so
 * this is written to the same contract (an error boundary + a WebGLFallback).
 * The fallback is a pure-CSS gold aurora: no WebGL, no inline style attributes.
 */
interface BoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

export class WebGLErrorBoundary extends React.Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("WebGL background failed — using CSS fallback", error);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function WebGLFallback({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`dalolx-aurora-fallback ${className}`.trim()}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_72%_30%,rgba(92,227,252,0.22),transparent_45%),radial-gradient(ellipse_at_18%_78%,rgba(90,123,255,0.16),transparent_42%)]" />
    </div>
  );
}
