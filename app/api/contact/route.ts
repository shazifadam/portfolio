import { NextResponse } from "next/server";
import { Resend } from "resend";
import { rateLimit } from "@/lib/rate-limit";
import {
  CONTACT_MESSAGES,
  validateEmail,
  validateMessage,
  validateName,
} from "@/lib/contact-validation";
import { emailDomainCanReceiveMail } from "@/lib/email-domain";
import { TURNSTILE_TOKEN_MAX_LENGTH } from "@/lib/turnstile";
import {
  getTurnstileServerConfig,
  verifyTurnstileToken,
} from "@/lib/turnstile-server";

// Node runtime so the Resend SDK has access to crypto/streams it expects, and
// so the MX check can use node:dns.
export const runtime = "nodejs";

type Payload = {
  name?: unknown;
  email?: unknown;
  message?: unknown;
  /** Honeypot — see below. Never rendered visibly by the form. */
  company?: unknown;
  /** Cloudflare Turnstile response token (lib/turnstile-server.ts). */
  turnstileToken?: unknown;
};

// Field rules and the anchored email pattern live in lib/contact-validation.ts,
// shared with ContactForm so client and server can never disagree.

// 16 KB is ~3x the largest legitimate payload (5000-char message + fields).
const MAX_BODY_BYTES = 16384;

// 3 messages per hour per IP. Generous for a human, useless for a bot.
const RATE_LIMIT = 3;
const RATE_WINDOW_SECONDS = 3600;

export async function POST(req: Request) {
  // ── Same-origin: the form is the only intended caller ────────────────
  // Comparing Origin's host to the request's Host header keeps this working
  // unchanged across prod (www.shazifadam.com), Vercel previews
  // (*.vercel.app) and localhost — no allow-list to maintain. A missing
  // Origin is allowed (non-browser clients, some older browsers).
  const originHeader = req.headers.get("origin");
  const hostHeader = req.headers.get("host");
  if (originHeader) {
    let originHost: string | null = null;
    try {
      originHost = new URL(originHeader).host;
    } catch {
      originHost = null;
    }
    if (!originHost || !hostHeader || originHost !== hostHeader) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  }
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  // ── Body shape guards, cheapest first ────────────────────────────────
  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body too large." }, { status: 413 });
  }
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) {
    return NextResponse.json(
      { error: "Unsupported content type." },
      { status: 415 },
    );
  }

  // content-length can lie (or be absent on chunked bodies), so re-check the
  // real text before handing it to JSON.parse.
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body too large." }, { status: 413 });
  }

  let payload: Payload;
  try {
    payload = JSON.parse(raw) as Payload;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  // `null`, an array or a bare string would otherwise throw below (500).
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // ── Honeypot ─────────────────────────────────────────────────────────
  // The form ships a hidden `company` field no human ever fills. Anything in
  // it is a bot: return the same success shape it would get from a real send
  // so it never learns the submission was dropped, and send nothing.
  if (typeof payload.company === "string" && payload.company.trim() !== "") {
    return NextResponse.json({ ok: true });
  }

  // ── Field validation (same rules as the form) ─────────────────────────
  const fieldError =
    validateName(payload.name) ??
    validateEmail(payload.email) ??
    validateMessage(payload.message);
  if (fieldError) {
    return NextResponse.json({ error: `${fieldError}.` }, { status: 400 });
  }
  // Validators passed, so all three are non-empty strings.
  const name = (payload.name as string).trim();
  const email = (payload.email as string).trim();
  const message = (payload.message as string).trim();

  // The domain must be able to receive mail. Fails open on anything but a
  // definitive "no" (see lib/email-domain.ts).
  const domain = email.slice(email.lastIndexOf("@") + 1);
  if (!(await emailDomainCanReceiveMail(domain))) {
    return NextResponse.json(
      { error: "That email domain can't receive mail. Check the address." },
      { status: 400 },
    );
  }

  // Client IP, shared by Turnstile (remoteip) and the rate limit. Vercel
  // always sets x-forwarded-for; the first entry is the client.
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    null;

  // ── Captcha (Cloudflare Turnstile) ───────────────────────────────────
  // Before the rate limit so failed challenges don't burn a real visitor's
  // quota, and before Resend so no unverified request sends mail. Fails
  // CLOSED when Cloudflare can't be reached: spam is the problem this layer
  // solves, and the honeypot / rate limit / MX check already fail open.
  const captcha = getTurnstileServerConfig();
  if (captcha.enabled) {
    const token = payload.turnstileToken;
    if (typeof token !== "string" || token.trim() === "") {
      return NextResponse.json(
        { error: CONTACT_MESSAGES.captchaRequired },
        { status: 400 },
      );
    }
    if (token.length > TURNSTILE_TOKEN_MAX_LENGTH) {
      return NextResponse.json(
        { error: "Verification failed. Please try again." },
        { status: 400 },
      );
    }
    const verdict = await verifyTurnstileToken(token, captcha.secret, clientIp);
    if (!verdict.ok) {
      if (verdict.reason === "unavailable") {
        return NextResponse.json(
          {
            error:
              "Verification is unavailable right now. Please try again in a minute.",
          },
          { status: 503 },
        );
      }
      console.warn("[contact] turnstile rejected", verdict.errorCodes);
      return NextResponse.json(
        { error: "Verification failed. Please try again." },
        { status: 400 },
      );
    }
  } else {
    console.warn(`[contact] captcha OFF: ${captcha.reason}`);
  }

  // ── Rate limit, keyed on the client IP ───────────────────────────────
  // Falls back to a shared "unknown" bucket rather than letting
  // header-strippers through unlimited.
  const limit = await rateLimit(`contact:${clientIp ?? "unknown"}`, {
    limit: RATE_LIMIT,
    windowSeconds: RATE_WINDOW_SECONDS,
  });
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many messages — try again in an hour." },
      { status: 429, headers: { "Retry-After": String(limit.resetSeconds) } },
    );
  }

  // Sender + recipient + key all come from env so the same code path works
  // against Resend's sandbox sender (onboarding@resend.dev) before the
  // shazifadam.com domain is verified, and against the production sender
  // afterwards — no code change required.
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_TO_EMAIL;
  const from = process.env.RESEND_FROM_EMAIL ?? "onboarding@resend.dev";

  if (!apiKey || !to) {
    return NextResponse.json(
      { error: "Email service not configured." },
      { status: 500 },
    );
  }

  const resend = new Resend(apiKey);

  // Belt-and-braces against header injection: CR/LF/tab stripped from every
  // value that ends up in a mail header (replyTo, subject), not just the
  // subject. The email regex already rejects whitespace, so this is the
  // second lock on the same door.
  const replyTo = email.replace(/[\r\n\t]/g, "");
  const subjectName = name.replace(/[\r\n\t]/g, " ");

  try {
    const { error } = await resend.emails.send({
      from,
      to,
      replyTo,
      subject: `WEBSITE INQUIRY - ${subjectName}`,
      text: `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`,
      // Lightweight HTML so the inbox preview reads cleanly without a heavy
      // template — the plain-text fallback above stays readable too.
      html: `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111110;line-height:1.5">
          <p><strong>Name:</strong> ${escapeHtml(name)}</p>
          <p><strong>Email:</strong> <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a></p>
          <p><strong>Message:</strong></p>
          <p style="white-space:pre-wrap">${escapeHtml(message)}</p>
        </div>
      `,
    });

    if (error) {
      console.error("[contact] resend error", error);
      return NextResponse.json(
        { error: "Failed to send. Try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[contact] resend threw", err);
    return NextResponse.json(
      { error: "Failed to send. Try again." },
      { status: 502 },
    );
  }
}

// Minimal HTML escape so user input can't inject markup into the email body.
function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
