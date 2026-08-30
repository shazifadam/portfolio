// Structured-data emitter. Renders a single ld+json script tag; pass one
// object or an array (or a single object using @graph).
//
// Every `<` is rewritten to its JSON unicode escape so CMS-authored text
// landing in a headline/description can never close the script tag early.
// The escape is still valid JSON, so parsers read the value unchanged.
export function JsonLd({
  data,
}: {
  data: Record<string, unknown> | Record<string, unknown>[];
}) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
