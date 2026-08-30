"use client";

import { m } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  REVEAL_INITIAL,
  revealMotionProps,
  useReveal,
} from "@/components/motion/useReveal";

// Reveals a single grid card with the standard blur+rise+fade transition —
// same values and SSR-visible phase machine as <BlurReveal> (see `useReveal`).
//
// On desktop (≥ md), `columnIndex` produces a row-aware right-to-left stagger:
//   - columnIndex === 1 (right) → delay 0
//   - columnIndex === 0 (left)  → delay 0.2s
// Both cards in a row enter the viewport at roughly the same instant (they
// share a top edge with `items-start`), so the delay produces a clean
// right-first / left-after sequence per row.
//
// On mobile (single column) the column-based delay is suppressed — every card
// uses delay 0 and animates as it scrolls into view individually.
//
// Layout (width / flex-basis) is owned by `className` so this wrapper slots
// into existing flex/grid layouts without changing the card's footprint.

export function CardReveal({
  children,
  columnIndex = 0,
  className,
}: {
  children: ReactNode;
  columnIndex?: 0 | 1;
  className?: string;
}) {
  const { ref, phase, onAnimationComplete } = useReveal<HTMLDivElement>();

  // Track viewport so the column-based delay only applies on desktop.
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const delay = isDesktop && columnIndex === 0 ? 0.2 : 0;

  return (
    <m.div
      ref={ref}
      data-reveal
      className={cn(className)}
      initial={REVEAL_INITIAL}
      onAnimationComplete={onAnimationComplete}
      {...revealMotionProps(phase, delay)}
    >
      {children}
    </m.div>
  );
}
