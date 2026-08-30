import { NextResponse } from "next/server";
import { Resend } from "resend";
import { rateLimit } from "@/lib/rate-limit";

// Node runtime so the Resend SDK has access to crypto/streams it expects.
// Edge runtime would also work but offers no advantage for this endpoint.
export const runtime = "nodejs";

type Payload = {
  name?: string;
  email?: string;
  message?: string;
  /** Honeypot — see below. Never rendered visibly by the form. */
  company?: string;
};

// Anchored AND stricter than "anything@anything": the classic /[^\s@]+@…/
// still accepts "<x>a@b.co</x>" because angle brackets aren't whitespace, and
// that string would then land in a replyTo header. So brackets, quotes,
// commas, semicolons, colons and backslashes are excluded from every part,
// and the TLD needs at least two characters.
const EMAIL_PATTERN =
  /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]{2,}$/;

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

  // ── Honeypot ─────────────────────────────────────────────────────────
  // The form ships a hidden `company` field no human ever fills. Anything in
  // it is a bot: return the same success shape it would get from a real send
  // so it never learns the submission was dropped, and send nothing.
  if (typeof payload.company === "string" && payload.company.trim() !== "") {
    return NextResponse.json({ ok: true });
  }

  const name = payload.name?.trim();
  const email = payload.email?.trim();
  const message = payload.message?.trim();

  if (!name || !email || !message) {
    return NextResponse.json(
      { error: "Name, email, and message are all required." },
      { status: 400 },
    );
  }
  if (name.length > 200) {
    return NextResponse.json(
      { error: "Name is too long (200 chars max)." },
      { status: 400 },
    );
  }
  if (email.length > 320) {
    return NextResponse.json(
      { error: "Email address is too long." },
      { status: 400 },
    );
  }
  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json(
      { error: "Enter a valid email address." },
      { status: 400 },
    );
  }
  if (message.length > 5000) {
    return NextResponse.json(
      { error: "Message is too long (5000 chars max)." },
      { status: 400 },
    );
  }

  // ── Rate limit, keyed on the client IP ───────────────────────────────
  // Vercel always sets x-forwarded-for; the first entry is the client. Falls
  // back to a shared "unknown" bucket rather than letting header-strippers
  // through unlimited.
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "unknown";
  const limit = await rateLimit(`contact:${ip}`, {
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
