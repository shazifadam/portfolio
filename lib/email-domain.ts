// Server-only: can an email domain receive mail? Used by /api/contact after
// the address has already passed EMAIL_PATTERN.
//
// FAILS OPEN. Only a definitive DNS answer rejects an address:
//   - ENOTFOUND: the domain does not exist.
//   - no MX (ENODATA or an empty list) AND no A/AAAA to fall back to
//     (RFC 5321 "implicit MX").
//   - a null MX (RFC 7505: a single record pointing at ".", meaning the domain
//     explicitly accepts no mail).
// Any other error, or the 3 second budget running out, accepts the address. A
// slow or broken resolver must never cost a real visitor their message; the
// captcha, honeypot and rate limit are the spam layers, this one only catches
// typos and made-up domains.

import { Resolver } from "node:dns/promises";

const DNS_BUDGET_MS = 3000;

type DnsError = { code?: unknown };
const codeOf = (err: unknown): unknown => (err as DnsError | null)?.code;
const isNoSuchDomain = (err: unknown) => codeOf(err) === "ENOTFOUND";
const isNoRecords = (err: unknown) =>
  codeOf(err) === "ENODATA" || codeOf(err) === "ENOTFOUND";

/** "yes" / "no" are definitive; "unknown" means fail open. */
type Answer = "yes" | "no" | "unknown";

async function checkDomain(resolver: Resolver, domain: string): Promise<Answer> {
  try {
    const mx = await resolver.resolveMx(domain);
    const real = mx.filter((r) => r.exchange && r.exchange !== ".");
    if (real.length > 0) return "yes";
    // Records exist but every one is a null MX: the domain refuses mail.
    if (mx.length > 0) return "no";
  } catch (err) {
    if (isNoSuchDomain(err)) return "no";
    if (codeOf(err) !== "ENODATA") return "unknown";
  }

  // No MX records: mail falls back to the domain's own address records.
  const [a, aaaa] = await Promise.allSettled([
    resolver.resolve4(domain),
    resolver.resolve6(domain),
  ]);
  const has = (r: PromiseSettledResult<string[]>) =>
    r.status === "fulfilled" && r.value.length > 0;
  const none = (r: PromiseSettledResult<string[]>) =>
    (r.status === "fulfilled" && r.value.length === 0) ||
    (r.status === "rejected" && isNoRecords(r.reason));
  if (has(a) || has(aaaa)) return "yes";
  if (none(a) && none(aaaa)) return "no";
  return "unknown";
}

/**
 * Resolves false only when DNS definitively says the domain cannot receive
 * mail. Everything else (including timeouts) resolves true.
 */
export async function emailDomainCanReceiveMail(domain: string): Promise<boolean> {
  const resolver = new Resolver({ timeout: DNS_BUDGET_MS, tries: 1 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<Answer>((resolve) => {
    timer = setTimeout(() => {
      resolver.cancel();
      resolve("unknown");
    }, DNS_BUDGET_MS);
  });
  try {
    const answer = await Promise.race([
      checkDomain(resolver, domain).catch((): Answer => "unknown"),
      deadline,
    ]);
    return answer !== "no";
  } finally {
    clearTimeout(timer);
  }
}
