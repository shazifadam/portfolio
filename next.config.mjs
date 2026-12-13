// Content-Security-Policy for the marketing site (everything except /studio).
//
// ENFORCED since 2026-08-30. It ran as Report-Only for a release cycle; a
// headless-Chrome sweep of all 10 public routes on that date produced zero
// violations, so the header was flipped to `Content-Security-Policy`. There is
// no reporting endpoint, so no `report-uri` / `report-to`: violations surface
// only in the browser console — which now also means they BREAK the page.
// Adding any third-party origin (script, image, font, XHR host) means adding
// it to this policy FIRST, in the same change.
//
// Origins were derived from an audit of app/ components/ lib/ sanity/:
//   - no <script>/<iframe>/dangerouslySetInnerHTML anywhere
//   - next/font self-hosts Inter + STK Bureau Serif (no fonts.gstatic.com)
//   - the only remote host is cdn.sanity.io (images + case-study MP4s)
//   - Vercel Analytics + Speed Insights serve from /_vercel/* (same-origin) in
//     production and from va.vercel-scripts.com in dev/debug mode
//   - challenges.cloudflare.com: the Turnstile captcha on /contact (script,
//     its iframe and its XHR), added 2026-12-13
//
// `frame-ancestors` and `upgrade-insecure-requests` are live now that the
// header is enforced; framing and TLS are belt-and-braces covered by
// X-Frame-Options and HSTS too.
const siteCsp = [
  "default-src 'self'",
  // Next 14 emits inline bootstrap scripts without a nonce (nonces would need
  // middleware, which this repo doesn't have) — 'unsafe-inline' is required.
  // No 'unsafe-eval': Framer Motion's LazyMotion/`m` doesn't need it.
  // challenges.cloudflare.com = Turnstile api.js, loaded only by the contact form.
  "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com https://challenges.cloudflare.com",
  // framer-motion writes inline styles on animating elements.
  "style-src 'self' 'unsafe-inline'",
  // data: covers the grain texture SVG in globals.css.
  "img-src 'self' data: blob: https://cdn.sanity.io",
  "media-src 'self' https://cdn.sanity.io",
  "font-src 'self' data:",
  "connect-src 'self' https://*.sanity.io wss://*.sanity.io https://va.vercel-scripts.com https://vitals.vercel-insights.com https://challenges.cloudflare.com",
  // The Turnstile widget renders in a Cloudflare iframe; nothing else frames.
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

// Looser policy for the embedded Sanity Studio, which is a full SPA: it
// evaluates generated code paths (GROQ / Vision), talks to the Sanity APIs
// directly, and uses blob: workers.
//
// Deliberately still Report-Only: the 2026-08-30 sweep couldn't exercise a
// logged-in Studio session, so the policy is unproven past the login screen.
// It did catch one real violation — core.sanity-cdn.com/bridge.js (and
// bridge-*.js), the Studio's presentation bridge — hence that origin in both
// script-src and connect-src.
const studioCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://core.sanity-cdn.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cdn.sanity.io https://*.sanity.io",
  "font-src 'self' data:",
  "connect-src 'self' https://*.sanity.io wss://*.sanity.io https://api.sanity.io https://*.api.sanity.io https://core.sanity-cdn.com",
  "frame-src 'self' https://*.sanity.io",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

// Applied to every path including /studio — these never conflict, so they live
// in their own entry and the two entries below only carry what differs.
const universalHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  // Vercel already sets HSTS on custom domains; explicit here to document intent.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
      },
    ],
    // Sanity CDN URLs are content-addressed (the asset hash is in the path), so
    // a URL's bytes never change — a 30-day optimizer cache is safe and cuts
    // repeat transform work on Vercel.
    minimumCacheTTL: 2592000,
  },

  // Drop the `X-Powered-By: Next.js` fingerprint.
  poweredByHeader: false,

  async redirects() {
    // Vercel already handles http→https and trailing-slash normalisation.
    return [
      { source: "/index", destination: "/", permanent: true },
      { source: "/index.html", destination: "/", permanent: true },
    ];
  },

  async headers() {
    // Next applies EVERY matching `headers()` entry in order, assigning into a
    // single response-header map (`resHeaders[key] = value` in
    // next/dist/server/lib/router-utils/resolve-routes.js), so the last matching
    // entry wins for a given header name. Rather than rely on that, the site and
    // studio entries use mutually exclusive sources — the site entry's
    // negative-lookahead excludes /studio and /studio/* — so no header name is
    // ever set twice for the same path.
    return [
      { source: "/(.*)", headers: universalHeaders },
      {
        // Everything except /studio and /studio/**.
        source: "/((?!studio(?:/|$)).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          // Enforced — see the siteCsp comment.
          { key: "Content-Security-Policy", value: siteCsp },
        ],
      },
      {
        // In Next 14, `/studio/:path*` matches bare `/studio` as well as
        // `/studio/desk/...` (the `*` modifier makes the segment optional).
        source: "/studio/:path*",
        headers: [
          // The Studio has no presentation/preview tool configured, so it never
          // frames itself cross-origin — SAMEORIGIN is enough.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Harmless duplicate of the route-level noindex on /studio.
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // Still Report-Only — see the studioCsp comment.
          { key: "Content-Security-Policy-Report-Only", value: studioCsp },
        ],
      },
    ];
  },
};

export default nextConfig;
