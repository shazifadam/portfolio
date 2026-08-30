"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Wrapper for the site's CSS marquees (currently the home artwork strip).
//
// The track animation is a 120s infinite `translateX`, which keeps the
// compositor busy for the whole session even when nobody can see it. This
// pauses it whenever it is pointless or unwanted:
//   - off-screen (IntersectionObserver) — no work while it isn't visible
//   - pointer hovering the strip — lets people actually look at a tile
//   - focus inside the strip — a keyboard user tabbing through can't be
//     chasing a moving target (React's onFocus/onBlur bubble, so this is
//     `focus-within` semantics)
//
// `content-visibility: auto` lets the browser skip layout/paint of the strip
// entirely while it is outside the viewport; the aspect-ratio on the outer
// element supplies the intrinsic size, so nothing jumps when it scrolls in.
//
// It starts RUNNING rather than paused so a no-JS visitor still gets the
// marquee; the observer pauses it within a frame if it's off-screen.

export function Marquee({
  children,
  className,
  trackClassName,
}: {
  children: ReactNode;
  /** Classes for the outer (clipping) element. */
  className?: string;
  /** Classes for the moving track — include the animation utility here. */
  trackClassName?: string;
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const el = outerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => setOnScreen(entry.isIntersecting),
      { rootMargin: "100px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const paused = !onScreen || hovering || focused;

  return (
    <div
      ref={outerRef}
      className={className}
      style={{ contentVisibility: "auto" }}
      onPointerEnter={() => setHovering(true)}
      onPointerLeave={() => setHovering(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <div
        className={trackClassName}
        style={{ animationPlayState: paused ? "paused" : "running" }}
      >
        {children}
      </div>
    </div>
  );
}
