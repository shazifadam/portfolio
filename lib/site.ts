// Canonical origin for the live site. The apex (shazifadam.com) 307-redirects
// to www at the Vercel domain level, so every absolute URL we emit — OG image
// URLs, sitemap entries, robots — must already be the www host or crawlers
// and social scrapers eat a redirect on each one.
//
// Single source of truth for app/layout.tsx (metadataBase), app/sitemap.ts
// and app/robots.ts.
export const SITE_URL = "https://www.shazifadam.com";

export const SITE_NAME = "Shazif Adam";

// Identity facts behind the Person node in the JSON-LD graph
// (components/seo/JsonLd.tsx, mounted in app/layout.tsx). The description
// matches the site-wide meta description so structured data and metadata
// can't drift apart.
export const PERSON = {
  name: "Shazif Adam",
  jobTitle: "Co-Founder & Creative Director, Encrea Studio",
  description:
    "Product and brand designer based in Malé, Maldives. Designing and building for international clients.",
};

// `sameAs` profiles for the Person node. components/layout/Footer.tsx still
// carries its own copy of this list (it needs a label per link); if a profile
// is added or dropped, update both until the Footer is refactored to consume
// this.
export const SOCIAL_URLS = [
  "https://www.instagram.com/shazifadam/",
  "https://www.threads.com/@shazifadam",
  "https://www.linkedin.com/in/shazifadam/",
  "https://x.com/shazifadam",
];
