import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/layout/Container";
import { BlurReveal } from "@/components/motion/BlurReveal";
import { CardReveal } from "@/components/motion/CardReveal";
import { JournalBody } from "@/components/journal/JournalBody";
import { JournalShare } from "@/components/journal/JournalShare";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  formatJournalDate,
  getAllJournalSlugs,
  getJournalEntries,
  getJournalEntry,
  type JournalEntry,
} from "@/lib/journal";
import { portableTextToPlain } from "@/lib/utils";
import { SITE_URL } from "@/lib/site";

export const revalidate = 60;

// Search engines get real prose: the editor's summary if there is one,
// otherwise the opening of the article body, otherwise the OG line. Shared
// so the <meta name="description"> and the Article node in JSON-LD can never
// drift apart.
function articleDescription(entry: JournalEntry): string {
  return (
    entry.summary?.trim() ||
    portableTextToPlain(entry.body) ||
    `${entry.title} — Shazif Adam`
  );
}

export async function generateStaticParams() {
  const slugs = await getAllJournalSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const entry = await getJournalEntry(params.slug);
  if (!entry) {
    return {
      title: "The Offcuts",
      alternates: { canonical: `/journal/${params.slug}` },
    };
  }

  // OG description = title — Shazif Adam (per spec). Cover image is the
  // article's own coverImageUrl (already a 2400px Sanity URL from
  // getJournalEntry); falls back to the journal listing's static
  // /og/the-offcuts.png when no cover is set.
  const ogDescription = `${entry.title} — Shazif Adam`;
  const ogImage = entry.coverImageUrl ?? "/og/the-offcuts.png";

  const description = articleDescription(entry);

  return {
    title: entry.title,
    description,
    alternates: {
      canonical: `/journal/${params.slug}`,
    },
    openGraph: {
      title: `${entry.title} — Shazif Adam`,
      description: ogDescription,
      url: `/journal/${params.slug}`,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${entry.title} — Shazif Adam`,
        },
      ],
    },
    twitter: {
      title: `${entry.title} — Shazif Adam`,
      description: ogDescription,
      images: [ogImage],
    },
  };
}

export default async function JournalEntryPage({
  params,
}: {
  params: { slug: string };
}) {
  const [entry, allEntries] = await Promise.all([
    getJournalEntry(params.slug),
    getJournalEntries(),
  ]);
  if (!entry) notFound();

  // "More from Offcuts" — up to two other entries, excluding the current
  // one. Falls back gracefully when the dataset has fewer entries.
  const moreEntries = allEntries.filter((e) => e.slug !== params.slug).slice(0, 2);

  // Article node. author + publisher point at the Person declared once in
  // app/layout.tsx rather than restating it, so Google folds every article
  // into the same author entity.
  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: entry.title,
    description: articleDescription(entry),
    ...(entry.coverImageUrl ? { image: entry.coverImageUrl } : {}),
    ...(entry.publishedAt ? { datePublished: entry.publishedAt } : {}),
    ...(entry._updatedAt ? { dateModified: entry._updatedAt } : {}),
    author: { "@id": `${SITE_URL}/#person` },
    publisher: { "@id": `${SITE_URL}/#person` },
    mainEntityOfPage: `${SITE_URL}/journal/${params.slug}`,
    inLanguage: "en",
  };

  return (
    <article>
      <JsonLd data={articleJsonLd} />
      <section className="bg-brand-white py-20 md:py-36">
        <Container>
          {/* Article column — 770px on desktop, full-width on mobile. */}
          <div className="mx-auto flex max-w-[500px] flex-col gap-10 lg:max-w-[770px]">
            {/* Header: title → author block. Title and author row are both
                centred horizontally; byline + date stay left-aligned within
                the row so the two text lines align flush against the
                headshot's right edge. `text-balance` evens out the
                multi-line title for a tighter visual block. */}
            <BlurReveal>
              <div className="flex flex-col items-center gap-10 text-center">
                <h1 className="text-h2 text-balance text-semantic-text-primary">
                  {entry.title}
                </h1>
                <div className="flex items-center gap-3">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-semantic-border-light">
                    <Image
                      src="/images/headshot-1.png"
                      alt="Shazif Adam"
                      fill
                      sizes="48px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex flex-col items-start text-left">
                    <span className="text-p2 text-semantic-text-primary">
                      by Shazif Adam
                    </span>
                    {entry.publishedAt && (
                      <span className="text-journal-meta text-semantic-text-secondary">
                        On {formatJournalDate(entry.publishedAt)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </BlurReveal>

            <BlurReveal>
              <JournalBody value={entry.body} />
            </BlurReveal>

            {/* Share row — sits at the foot of the article column,
                centred under the body just like the title above. */}
            <BlurReveal>
              <JournalShare slug={entry.slug} title={entry.title} />
            </BlurReveal>
          </div>
        </Container>
      </section>

      {/* More from Offcuts — surfaces up to two other entries on its own
          primary-bg section so the colour shift signals "you're done with
          the article, here's more". Hidden when there aren't any other
          entries. Heading and grid are left-aligned by default; the
          wrapper drops its mobile max-width on desktop so the grid spans
          the full container. */}
      {moreEntries.length > 0 && (
        <section className="bg-semantic-surface-primary py-20 md:py-36">
          <Container>
            <div className="mx-auto flex max-w-[520px] flex-col gap-10 md:max-w-none">
              <BlurReveal>
                <h2 className="text-h2 text-semantic-text-primary">
                  More from Offcuts
                </h2>
              </BlurReveal>

              <div className="grid w-full grid-cols-1 gap-x-10 gap-y-16 md:grid-cols-2">
                {moreEntries.map((other, i) => (
                  <CardReveal
                    key={other._id}
                    columnIndex={(i % 2) as 0 | 1}
                  >
                    <Link
                      href={`/journal/${other.slug}`}
                      className="group flex flex-col gap-6"
                    >
                      {other.coverImageUrl && (
                        <div className="relative aspect-[10/7] w-full overflow-hidden rounded-sm bg-semantic-border-light">
                          <Image
                            src={other.coverImageUrl}
                            alt=""
                            fill
                            sizes="(max-width: 768px) 100vw, 50vw"
                            className="object-cover"
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-3">
                        {other.publishedAt && (
                          <p className="text-journal-meta text-semantic-text-secondary">
                            {formatJournalDate(other.publishedAt)}
                          </p>
                        )}
                        <h3 className="text-h3 text-semantic-text-primary">
                          {other.title}
                        </h3>
                        {other.summary && (
                          <p className="text-p2 text-semantic-text-secondary">
                            {other.summary}
                          </p>
                        )}
                      </div>
                    </Link>
                  </CardReveal>
                ))}
              </div>
            </div>
          </Container>
        </section>
      )}
    </article>
  );
}

