"use client";

import { m } from "framer-motion";
import type { ReactNode } from "react";
import {
  REVEAL_INITIAL,
  revealMotionProps,
  useReveal,
} from "@/components/motion/useReveal";

// Standard scroll reveal for heading / text blocks below the hero:
// `blur 16px → 0` + `y 12 → 0` (+ `opacity 0 → 1` for blocks that were below
// the fold), 1.5s ease-smooth — the grain-emerges look.
//
// SSR-visible since 2026-08-30: the server renders the block blurred + offset
// but painted, and only blocks below the first viewport are hidden — after
// mount, never in the HTML. See `useReveal` for the phase machine, the
// no-flash guarantee and the no-JS fallback.

export function BlurReveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const { ref, phase, onAnimationComplete } = useReveal<HTMLDivElement>();

  return (
    <m.div
      ref={ref}
      data-reveal
      className={className}
      initial={REVEAL_INITIAL}
      onAnimationComplete={onAnimationComplete}
      {...revealMotionProps(phase, delay)}
    >
      {children}
    </m.div>
  );
}
