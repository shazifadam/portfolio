import type { Metadata } from "next";
import { ProtectedImage } from "@/components/ui/ProtectedImage";
import { notFound } from "next/navigation";
import { PortableText } from "@portabletext/react";
import { Container } from "@/components/layout/Container";
import { TagPill } from "@/components/ui/TagPill";
import { BlurReveal } from "@/components/motion/BlurReveal";
import { SectionBlock } from "@/components/case-study/SectionBlock";
import { PortableBody } from "@/components/case-study/PortableBody";
import {
  ContentBlock,
  type ContentBlockData,
} from "@/components/case-study/ContentBlock";
import { WorkGrid } from "@/components/case-study/WorkGrid";
import { CaseStudyMeta } from "@/components/case-study/CaseStudyMeta";
import { JsonLd } from "@/components/seo/JsonLd";
import { LazyVideo } from "@/components/ui/LazyVideo";
import { mapSanityCard, type SanityCaseStudyCard } from "@/lib/case-studies";
import { portableTextToPlain } from "@/lib/utils";
import { SITE_URL } from "@/lib/site";
import { client } from "@/sanity/lib/client";
import { urlFor } from "@/sanity/lib/image";
import {
  caseStudyBySlugQuery,
  allCaseStudySlugsQuery,
} from "@/sanity/lib/queries";
import { TAGS, type TagValue } from "@/lib/tags";
import type { SanityImageSource } from "@sanity/image-url";

export const revalidate = 60;

export async function generateStaticParams() {
  try {
    const slugs = await client.fetch<string[]>(allCaseStudySlugsQuery);
    return slugs.map((slug) => ({ slug }));
  } catch {
    return [];
  }
}

type PostLaunchBlock = {
  _key: string;
  title?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body?: any[];
};

type CaseStudyDoc = SanityCaseStudyCard & {
  publishedAt?: string;
  coverVideo?: { asset?: { url?: string } };
  myRole?: string;
  team?: string;
  showTeamLink?: boolean;
  teamUrl?: string;
  scope?: string;
  deliveredIn?: string;
  showOverview?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  overviewBody?: any[];
  showChallenges?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  challengesBody?: any[];
  showObjectives?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  objectivesBody?: any[];
  showApproach?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  approachBody?: any[];
  contentBlocks?: ContentBlockData[];
  showPostLaunch?: boolean;
  postLaunchBlocks?: PostLaunchBlock[];
  similarStudies?: SanityCaseStudyCard[];
};

// Full title as one string — "Start — End" when there's a second half.
function fullTitle(doc: CaseStudyDoc): string {
  return `${doc.titleStart}${doc.titleEnd ? ` — ${doc.titleEnd}` : ""}`;
}

// Crawler-facing description: the opening of the overview body, falling back
// to the title pair. Shared by generateMetadata and the page's JSON-LD so the
// two can't drift.
function caseStudyDescription(doc: CaseStudyDoc): string {
  return (
    portableTextToPlain(doc.overviewBody) ||
    `${fullTitle(doc)}. Case study by Shazif Adam.`
  );
}

// 1200×630 social crop of the cover, or the /work listing's default card.
function caseStudyOgImage(doc: CaseStudyDoc): string {
  return doc.coverImage
    ? urlFor(doc.coverImage as SanityImageSource)
        .width(1200)
        .height(630)
        .quality(85)
        .url()
    : "/og/case-studies.png";
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  try {
    const doc = await client.fetch<CaseStudyDoc | null>(caseStudyBySlugQuery, {
      slug: params.slug,
    });
    if (!doc) {
      return {
        title: "Case Study",
        alternates: { canonical: `/work/${params.slug}` },
      };
    }

    // OG description follows Shazif's spec — title-with-byline, identical
    // for every shared case-study link, distinct from the body description
    // search engines crawl. Cover image (1200×630 crop) is generated via
    // Sanity's URL builder; if there's no cover, fall back to the default
    // /og/case-studies.png from the /work listing.
    const ogDescription = `${doc.titleStart} — Shazif Adam`;

    const description = caseStudyDescription(doc);
    const ogImage = caseStudyOgImage(doc);

    return {
      title: doc.titleStart,
      description,
      alternates: {
        canonical: `/work/${params.slug}`,
      },
      openGraph: {
        title: `${doc.titleStart} — Shazif Adam`,
        description: ogDescription,
        url: `/work/${params.slug}`,
        images: [
          {
            url: ogImage,
            width: 1200,
            height: 630,
            alt: `${doc.titleStart} — Shazif Adam`,
          },
        ],
      },
      twitter: {
        title: `${doc.titleStart} — Shazif Adam`,
        description: ogDescription,
        images: [ogImage],
      },
    };
  } catch {
    return {
      title: "Case Study",
      alternates: { canonical: `/work/${params.slug}` },
    };
  }
}

export default async function CaseStudyPage({
  params,
}: {
  params: { slug: string };
}) {
  let doc: CaseStudyDoc | null = null;
  try {
    doc = await client.fetch(caseStudyBySlugQuery, { slug: params.slug });
  } catch {
    doc = null;
  }
  if (!doc) notFound();

  const coverUrl = doc.coverImage
    ? urlFor(doc.coverImage as SanityImageSource).width(2400).quality(85).url()
    : null;

  const hasPostLaunch =
    doc.showPostLaunch && (doc.postLaunchBlocks?.length ?? 0) > 0;
  const hasSimilar = (doc.similarStudies?.length ?? 0) > 0;

  const canonicalUrl = `${SITE_URL}/work/${params.slug}`;
  const ogImage = caseStudyOgImage(doc);
  // Relative fallbacks (/og/case-studies.png) must be absolutised — structured
  // data is read outside the page's own origin.
  const jsonLdImage = ogImage.startsWith("http")
    ? ogImage
    : `${SITE_URL}${ogImage}`;
  const tagLabels = (doc.tags ?? []).map((t: TagValue) => TAGS[t]?.label ?? t);

  // CreativeWork for the case study itself + a BreadcrumbList so the SERP
  // shows Home › Case Studies › <title> instead of a bare URL. author/creator
  // reference the Person declared once in app/layout.tsx.
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      name: fullTitle(doc),
      description: caseStudyDescription(doc),
      image: jsonLdImage,
      url: canonicalUrl,
      ...(doc.publishedAt ? { datePublished: doc.publishedAt } : {}),
      author: { "@id": `${SITE_URL}/#person` },
      creator: { "@id": `${SITE_URL}/#person` },
      ...(tagLabels.length > 0
        ? { genre: tagLabels, keywords: tagLabels.join(", ") }
        : {}),
      inLanguage: "en",
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
        {
          "@type": "ListItem",
          position: 2,
          name: "Case Studies",
          item: `${SITE_URL}/work`,
        },
        {
          "@type": "ListItem",
          position: 3,
          name: fullTitle(doc),
          item: canonicalUrl,
        },
      ],
    },
  ];

  return (
    <article>
      <JsonLd data={jsonLd} />
      {/* ── White section: header + cover + sections + content blocks ─────
          Padding mirrors the Figma frame (pt-80 / pb-144 → py-20 / md:py-36).
          The WHOLE prose stack lives in this single section so backgrounds
          stay clean while bodies share the xl:pl-[350px] indent rhythm. */}
      <section className="bg-brand-white pt-10 pb-20 md:pt-16 md:pb-36">
        <Container>
          <div className="flex flex-col gap-10">
            {/* Title / tags / meta
                Mobile:  stacked — title → tags → meta panel (gap-10)
                Desktop: two columns, gap-[80px]
                  Left  (flex-1 min-w-0) — title + tags; min-w-0 lets the
                         H1 wrap at the flex boundary instead of overflowing.
                  Right (shrink-0 max-w-[460px]) — meta panel capped at 460px. */}
            <BlurReveal>
              <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:gap-[80px]">
                {/* Left col — title + tags */}
                <div className="flex min-w-0 flex-1 flex-col gap-4">
                  <h1 className="text-h1 text-brand-black">
                    <span
                      style={
                        doc.titleStartColor
                          ? { color: doc.titleStartColor }
                          : undefined
                      }
                    >
                      {doc.titleStart}
                    </span>
                    {doc.titleEnd && (
                      <>
                        {" "}
                        <span className="text-semantic-border-light">—</span>{" "}
                        {doc.titleEnd}
                      </>
                    )}
                  </h1>
                  {doc.tags && doc.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {doc.tags.map((t: TagValue) => (
                        <TagPill key={t} tag={t} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Right col — meta panel; hidden when no fields are set */}
                {(doc.myRole || doc.team || doc.scope || doc.deliveredIn) && (
                  <div className="shrink-0 lg:w-[460px]">
                    <CaseStudyMeta
                      myRole={doc.myRole}
                      team={doc.team}
                      showTeamLink={doc.showTeamLink}
                      teamUrl={doc.teamUrl}
                      scope={doc.scope}
                      deliveredIn={doc.deliveredIn}
                    />
                  </div>
                )}
              </div>
            </BlurReveal>

            {/* Cover — video takes precedence over image when both are set.
                Video renders at its natural proportions; image uses the fixed
                1232/720 aspect so the placeholder bg doesn't collapse. */}
            {(doc.coverVideo?.asset?.url || coverUrl) && (
              <BlurReveal>
                {doc.coverVideo?.asset?.url ? (
                  <LazyVideo
                    src={doc.coverVideo.asset.url}
                    poster={coverUrl ?? undefined}
                    className="w-full h-auto rounded-sm"
                  />
                ) : (
                  <div className="relative aspect-[1232/720] w-full overflow-hidden rounded-sm bg-semantic-border-light">
                    <ProtectedImage
                      src={coverUrl!}
                      alt={doc.titleStart}
                      fill
                      sizes="(max-width: 768px) 100vw, 1232px"
                      className="object-cover"
                      priority
                    />
                  </div>
                )}
              </BlurReveal>
            )}

            {/* Overview → Challenges → Objectives → Approach. Each gated by
                its own show* boolean. Order is fixed (matches Figma 183:3688). */}
            {doc.showOverview && doc.overviewBody && (
              <SectionBlock heading="Overview">
                <PortableBody value={doc.overviewBody} />
              </SectionBlock>
            )}
            {doc.showChallenges && doc.challengesBody && (
              <SectionBlock heading="Challenges">
                <PortableBody value={doc.challengesBody} />
              </SectionBlock>
            )}
            {doc.showObjectives && doc.objectivesBody && (
              <SectionBlock heading="Objectives">
                <PortableBody value={doc.objectivesBody} />
              </SectionBlock>
            )}
            {doc.showApproach && doc.approachBody && (
              <SectionBlock heading="Approach">
                <PortableBody value={doc.approachBody} />
              </SectionBlock>
            )}

            {/* Free-form content blocks (photoBlock + textBlock), in the
                order the editor arranged them. Renders after the four
                standard sections, before Post Launch. */}
            {doc.contentBlocks?.map((block) => (
              <ContentBlock key={block._key} block={block} />
            ))}

            {/* Post Launch Success */}
            {hasPostLaunch && (
              <SectionBlock heading="Post Launch Success" fullWidth>
                <div className="grid grid-cols-1 gap-y-10 gap-x-8 md:grid-cols-2">
                  {doc.postLaunchBlocks!.map((b) => (
                    <div key={b._key} className="flex flex-col gap-1">
                      {b.title && (
                        <h3 className="text-p1 text-semantic-text-primary">
                          {b.title}
                        </h3>
                      )}
                      {b.body && (
                        <div className="text-p2 text-semantic-text-secondary flex flex-col gap-[1lh]">
                          <PortableText value={b.body} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </SectionBlock>
            )}
          </div>
        </Container>
      </section>

      {/* ── Light-bg section: similar case studies ─────────────────────────
          Reuses the same WorkGrid masonry as home/work — 2 references max,
          enforced by the Sanity schema. Hidden entirely when none. */}
      {hasSimilar && (
        <section className="bg-semantic-surface-primary py-20 md:py-36">
          <Container>
            <SectionBlock heading="Similar Case Studies" fullWidth>
              {/* SectionBlock renders its heading as an h2 — cards go a level down. */}
              <WorkGrid
                items={doc.similarStudies!.map(mapSanityCard)}
                cardHeadingLevel="h3"
              />
            </SectionBlock>
          </Container>
        </section>
      )}
    </article>
  );
}
