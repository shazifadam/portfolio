// Local pass-through template tag. `groq` from next-sanity is a no-op at
// runtime (it exists purely so editors syntax-highlight the query), but
// importing it drags next-sanity into every route bundle that imports a
// query, app/sitemap.ts included. Re-implementing the tag here keeps the
// highlighting and drops the dependency.
const groq = (strings: TemplateStringsArray, ...values: unknown[]): string =>
  String.raw({ raw: strings }, ...values);

// Card-visible projection used everywhere a case study appears as a card
const cardFields = `
  _id,
  "slug": slug.current,
  titleStart,
  titleStartColor,
  titleEnd,
  tags,
  coverImage,
  coverVideo { asset->{ url } },
  order
`;

// Home shows 6 featured case studies — toggled per-doc via the `featured`
// boolean in the Sanity Studio. Order driven by the doc's `order` field
// (lower number = appears first). To change the count, update both the
// `[0...N]` slice here and `HOME_PROJECTS.slice(0, N)` in components/home/Work.tsx.
export const homeFeaturedCaseStudiesQuery = groq`
  *[_type == "caseStudy" && featured == true] | order(order asc)[0...6] {
    ${cardFields}
  }
`;

export const allCaseStudiesQuery = groq`
  *[_type == "caseStudy"] | order(order asc) {
    ${cardFields}
  }
`;

export const caseStudyBySlugQuery = groq`
  *[_type == "caseStudy" && slug.current == $slug][0] {
    ${cardFields},
    publishedAt,
    coverVideo { asset->{ url } },
    myRole, team, showTeamLink, teamUrl, scope, deliveredIn,
    showOverview, overviewBody,
    showChallenges, challengesBody,
    showObjectives, objectivesBody,
    showApproach, approachBody,
    contentBlocks[]{
      _type,
      _key,
      _type == "photoBlock" => {
        layout,
        images[]{ ..., asset-> },
        caption
      },
      _type == "videoBlock" => {
        video { asset->{ url } },
        caption
      },
      _type == "textBlock" => {
        heading,
        body
      }
    },
    showPostLaunch,
    postLaunchBlocks[]{
      _key,
      title,
      body
    },
    "similarStudies": similarStudies[]->{ ${cardFields} }
  }
`;

export const allCaseStudySlugsQuery = groq`
  *[_type == "caseStudy" && defined(slug.current)][].slug.current
`;

// Same set, but carrying `_updatedAt` so app/sitemap.ts can emit a real
// <lastmod> per URL instead of "now" on every request.
export const allCaseStudySlugsWithDatesQuery = groq`
  *[_type == "caseStudy" && defined(slug.current)] {
    "slug": slug.current,
    _updatedAt
  }
`;

export const journalEntriesQuery = groq`
  *[_type == "journalEntry"] | order(publishedAt desc) {
    _id,
    "slug": slug.current,
    title,
    summary,
    coverImage,
    publishedAt,
    tags
  }
`;

export const journalEntryBySlugQuery = groq`
  *[_type == "journalEntry" && slug.current == $slug][0] {
    _id,
    // Feeds the Article node's dateModified in the page's JSON-LD.
    _updatedAt,
    "slug": slug.current,
    title,
    summary,
    coverImage,
    publishedAt,
    tags,
    body[]{
      ...,
      _type == "image" => { ..., asset-> }
    }
  }
`;

export const allJournalSlugsQuery = groq`
  *[_type == "journalEntry" && defined(slug.current)][].slug.current
`;

// Dated counterpart — see allCaseStudySlugsWithDatesQuery.
export const allJournalSlugsWithDatesQuery = groq`
  *[_type == "journalEntry" && defined(slug.current)] {
    "slug": slug.current,
    _updatedAt
  }
`;

// /links — singleton document (fixed _id, see sanity/schemas/linksPage.ts).
export const linksPageQuery = groq`
  *[_type == "linksPage" && _id == $id][0] {
    name,
    role,
    photo,
    disciplines,
    featureCard { enabled, title, subtitle, image, ctaLabel, href },
    links[] { _key, title, subtitle, href, newTab }
  }
`;
