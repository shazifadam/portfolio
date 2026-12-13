// Cloudflare Turnstile: the client-safe half (site key, script loader, the
// `window.turnstile` type). The secret and the siteverify call live in
// lib/turnstile-server.ts, which must never be imported from a client file.
//
// Key resolution (the client decides from the SITE key only):
//   - NEXT_PUBLIC_TURNSTILE_SITE_KEY set     → use it.
//   - unset and NODE_ENV !== "production"    → Cloudflare's public always-pass
//                                              test key, so localhost works with
//                                              no setup.
//   - unset in production                    → null: captcha OFF, no widget.
// NEXT_PUBLIC_* and NODE_ENV are inlined at build time, so the client and the
// server of one deployment always agree on the site key.

/** Cloudflare's documented public test site key: always passes. */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";

export const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Cloudflare's documented maximum token length. */
export const TURNSTILE_TOKEN_MAX_LENGTH = 2048;

export function getTurnstileSiteKey(): string | null {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  if (key) return key;
  return process.env.NODE_ENV !== "production" ? TURNSTILE_TEST_SITE_KEY : null;
}

// Minimal typing for the parts of the Turnstile API this site uses.
export type TurnstileRenderOptions = {
  sitekey: string;
  theme?: "light" | "dark" | "auto";
  size?: "normal" | "flexible" | "compact";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
};

export type TurnstileApi = {
  render: (
    container: HTMLElement | string,
    options: TurnstileRenderOptions,
  ) => string | undefined;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_ID = "cf-turnstile-api";
let loadPromise: Promise<TurnstileApi> | null = null;

/**
 * Injects the Turnstile script once (only the contact form calls this, so it
 * never loads site-wide) and resolves with the API. Safe to call repeatedly,
 * including from a strict-mode double effect.
 */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile needs a browser"));
  }
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const done = () => {
      if (window.turnstile) resolve(window.turnstile);
      else fail();
    };
    const fail = () => {
      // Let a later mount try again rather than caching the failure.
      loadPromise = null;
      document.getElementById(SCRIPT_ID)?.remove();
      reject(new Error("Turnstile script failed to load"));
    };

    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", done, { once: true });
    script.addEventListener("error", fail, { once: true });
  });
  return loadPromise;
}
