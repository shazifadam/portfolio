// Cloudflare Turnstile: the SERVER half. Server-only: reads the secret, so
// never import this from a client component.
//
// The captcha is ON when both keys resolve:
//   - both env vars set                      → ON with the real keys.
//   - NODE_ENV !== "production"              → each missing key falls back to
//                                              Cloudflare's public always-pass
//                                              test key, so localhost needs no
//                                              setup.
//   - production with either key missing     → OFF: verification is skipped
//                                              and every request logs one
//                                              console.warn.
// OFF-until-both-exist lets this ship before the keys are created; the captcha
// switches on the moment both env vars are set in Vercel (the site key is
// inlined at build time, so that means a redeploy).
//
// Why the server needs BOTH keys and not just the secret: the client renders
// the widget from the site key alone. Mismatches resolve like this:
//   - site key set, secret missing → the widget renders and sends a token,
//     the server is OFF and ignores it. The form still works (no failure loop);
//     only the captcha is inert, and the warn says why.
//   - secret set, site key missing → no widget, so no token could ever arrive.
//     Requiring one would reject every visitor, so the server stays OFF too.

import { getTurnstileSiteKey } from "@/lib/turnstile";

/** Cloudflare's documented public test secret: always passes. */
const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5000;

export type TurnstileServerConfig =
  | { enabled: true; secret: string }
  | { enabled: false; reason: string };

export function getTurnstileServerConfig(): TurnstileServerConfig {
  const isProd = process.env.NODE_ENV === "production";
  const secret =
    process.env.TURNSTILE_SECRET_KEY?.trim() ||
    (isProd ? null : TURNSTILE_TEST_SECRET_KEY);
  const siteKey = getTurnstileSiteKey();

  if (secret && siteKey) return { enabled: true, secret };
  return {
    enabled: false,
    reason:
      !secret && !siteKey
        ? "TURNSTILE_SECRET_KEY and NEXT_PUBLIC_TURNSTILE_SITE_KEY are not set"
        : !secret
          ? "TURNSTILE_SECRET_KEY is not set"
          : "NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set",
  };
}

export type TurnstileVerifyResult =
  | { ok: true }
  /** Cloudflare answered and said no (bad, expired or reused token). */
  | { ok: false; reason: "failed"; errorCodes: string[] }
  /** Cloudflare could not be asked: network error, timeout, non-JSON. */
  | { ok: false; reason: "unavailable" };

export async function verifyTurnstileToken(
  token: string,
  secret: string,
  remoteIp: string | null,
): Promise<TurnstileVerifyResult> {
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body,
      signal: controller.signal,
      cache: "no-store",
    });
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      console.error("[contact] turnstile siteverify returned non-JSON", res.status);
      return { ok: false, reason: "unavailable" };
    }
    const result = (data ?? {}) as { success?: unknown; "error-codes"?: unknown };
    if (result.success === true) return { ok: true };
    const errorCodes = Array.isArray(result["error-codes"])
      ? result["error-codes"].filter((c): c is string => typeof c === "string")
      : [];
    return { ok: false, reason: "failed", errorCodes };
  } catch (err) {
    console.error("[contact] turnstile siteverify unreachable", err);
    return { ok: false, reason: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
