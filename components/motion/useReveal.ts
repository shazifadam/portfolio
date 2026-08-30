"use client";

import { useInView } from "framer-motion";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MutableRefObject,
} from "react";

// Shared scroll-reveal state machine behind <BlurReveal> and <CardReveal>.
//
// The look is the original blur reveal — `blur 16px → 0` + `y 12 → 0` over
// 1.5s — but the way it reaches the browser changed on 2026-08-30. The old
// implementation also started every wrapper at `opacity: 0`, and Framer emits
// `initial` as an inline style during SSR, so nothing below the hero was
// painted until hydration finished: /about's LCP image waited ~1.5s for JS,
// and no-JS visitors got a blank page. Now the server renders every block
// VISIBLE — blurred and offset, exactly as the hero always has — and the
// opacity part is applied only after mount, from a phase machine:
//
//   "initial" → server render + first client render. Blurred + offset but
//               painted, so LCP counts it and the page reads as "loading".
//   "settle"  → the element was inside the viewport at mount. It plays the
//               classic sharpen + rise from where it already is — no flash,
//               because it was never sharp before this.
//   "hidden"  → the element was below the fold at mount, so it is safe to
//               hide fully (opacity 0) until it scrolls in.
//   "reveal"  → it scrolled in; blur + rise + fade back to the resting state.
//
// The no-flash guarantee for "hidden" comes from the layout effect: the
// measurement, the synchronous `style.opacity = "0"` write and the state
// change all happen in the same commit, before the browser paints. Framer's
// own scheduler runs a frame later, which is exactly the gap that would flash.
//
// No-JS: app/layout.tsx carries a <noscript> rule that strips the inline
// filter/transform from every `[data-reveal]` element, so the SSR blur never
// strands a visitor without scripting.
//
// `useLayoutEffect` warns when React renders on the server, so pick the effect
// by environment — the layout timing only matters in the browser anyway.
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export type RevealPhase = "initial" | "settle" | "hidden" | "reveal";

/** Shared easing + duration for every reveal on the site (CLAUDE.md §7). */
export const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;
export const REVEAL_DURATION = 1.5;

const BLUR_ON = "blur(16px)";
const BLUR_OFF = "blur(0px)";

/** What the server renders: visible, blurred, 12px low. Passed as `initial`. */
export const REVEAL_INITIAL = { filter: BLUR_ON, y: 12 };
/** Resting state. */
export const REVEAL_VISIBLE = { opacity: 1, filter: BLUR_OFF, y: 0 };
/** Fully hidden — only ever applied after mount, to below-the-fold blocks. */
export const REVEAL_HIDDEN = { opacity: 0, filter: BLUR_ON, y: 12 };

export function useReveal<T extends HTMLElement>(): {
  ref: MutableRefObject<T | null>;
  phase: RevealPhase;
  /** Pass to `onAnimationComplete` — drops the settled `filter` property. */
  onAnimationComplete: () => void;
} {
  const ref = useRef<T | null>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const [phase, setPhase] = useState<RevealPhase>("initial");

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const inViewport = rect.top < window.innerHeight && rect.bottom > 0;

    if (inViewport) {
      setPhase("settle");
      return;
    }

    // Hide it here rather than waiting on Framer's next frame, otherwise the
    // element paints once at full opacity before the animation takes over.
    el.style.opacity = "0";
    setPhase("hidden");
  }, []);

  useEffect(() => {
    if (phase === "hidden" && inView) setPhase("reveal");
  }, [phase, inView]);

  // Remove the filter property entirely once settled — leaving
  // `filter: blur(0px)` active creates a stacking-context boundary that iOS
  // Safari renders as a visible ring around the element, and keeps a filter
  // layer alive for no reason.
  const onAnimationComplete = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (phase === "settle" || phase === "reveal") el.style.filter = "";
  }, [phase]);

  return { ref, phase, onAnimationComplete };
}

/**
 * Maps a phase to the `animate` / `transition` pair for the wrapping `m.div`.
 * Always paired with `initial={REVEAL_INITIAL}`, whose values the "initial"
 * phase repeats so nothing moves before the mount decision is made.
 */
export function revealMotionProps(phase: RevealPhase, delay: number) {
  const transition = {
    duration: REVEAL_DURATION,
    ease: REVEAL_EASE,
    delay,
  } as const;

  switch (phase) {
    case "settle":
      // Opacity is deliberately absent: in-viewport content is already
      // painted and must never blink out.
      return { animate: { filter: BLUR_OFF, y: 0 }, transition };
    case "hidden":
      return { animate: REVEAL_HIDDEN, transition: { duration: 0 } };
    case "reveal":
      return { animate: REVEAL_VISIBLE, transition };
    default:
      return { animate: REVEAL_INITIAL, transition: { duration: 0 } };
  }
}
