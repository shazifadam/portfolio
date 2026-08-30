// Dependency-free fixed-window rate limiter for the contact route.
//
// Two backends, selected at call time by env:
//
//   1. Upstash Redis REST — used when UPSTASH_REDIS_REST_URL and
//      UPSTASH_REDIS_REST_TOKEN are both set. Plain `fetch` against the REST
//      pipeline endpoint, no SDK (this repo adds no dependency for this).
//      Shared across every serverless instance and every region.
//
//   2. In-memory Map — the fallback when those env vars are absent. On Vercel
//      each lambda instance has its own module scope, so the counter is
//      PER-INSTANCE best-effort: a burst spread across cold starts can exceed
//      the limit. It still stops the common case (one bot hammering one warm
//      instance) and costs nothing. Setting the two Upstash env vars upgrades
//      this to a true shared limit with ZERO code change.
//
// Either way the limiter fails OPEN: if Redis is unreachable we allow the
// request and log. A dead cache must never block a real visitor's message.

export type RateLimitOptions = {
  /** Max requests allowed per window. */
  limit: number;
  /** Window length in seconds. */
  windowSeconds: number;
};

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  /** Seconds until the current window resets — feeds the Retry-After header. */
  resetSeconds: number;
};

// Fallback store. Module scope, so it lives as long as the instance does.
const memoryStore = new Map<string, { count: number; resetAt: number }>();

export async function rateLimit(
  key: string,
  { limit, windowSeconds }: RateLimitOptions,
): Promise<RateLimitResult> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    try {
      return await upstashLimit(url, token, key, limit, windowSeconds);
    } catch (err) {
      // Fail open — see the header comment.
      console.error("[rate-limit] upstash unreachable, allowing request", err);
      return { ok: true, remaining: limit, resetSeconds: 0 };
    }
  }

  return memoryLimit(key, limit, windowSeconds);
}

// INCR the counter and, only on the first hit of a window (EXPIRE ... NX),
// attach the TTL. One round-trip via the REST pipeline endpoint.
async function upstashLimit(
  url: string,
  token: string,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const res = await fetch(`${url.replace(/\/+$/, "")}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", key],
      ["EXPIRE", key, windowSeconds, "NX"],
    ]),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`upstash responded ${res.status}`);
  }

  const body = (await res.json()) as { result?: unknown; error?: string }[];
  const count = Number(body?.[0]?.result ?? 0);
  if (!Number.isFinite(count) || count <= 0) {
    throw new Error("upstash returned no counter");
  }

  return {
    ok: count <= limit,
    remaining: Math.max(0, limit - count),
    // The REST pipeline doesn't hand back the remaining TTL, so quote the full
    // window. Over-stating Retry-After is the safe direction.
    resetSeconds: windowSeconds,
  };
}

function memoryLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const entry = memoryStore.get(key);

  if (!entry || entry.resetAt <= now) {
    // Opportunistic sweep so a long-lived instance doesn't accumulate keys
    // for IPs that never come back.
    if (memoryStore.size > 5000) {
      // forEach, not for..of — the tsconfig target predates Map iteration.
      memoryStore.forEach((v, k) => {
        if (v.resetAt <= now) memoryStore.delete(k);
      });
    }
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1, resetSeconds: windowSeconds };
  }

  entry.count += 1;
  const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  return {
    ok: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    resetSeconds,
  };
}
