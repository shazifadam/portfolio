import { ProtectedImage } from "@/components/ui/ProtectedImage";
import { Container } from "@/components/layout/Container";
import { HorizontalRule } from "@/components/ui/HorizontalRule";
import { BlurReveal } from "@/components/motion/BlurReveal";
import { Marquee } from "@/components/ui/Marquee";

// Each tile can carry an optional image src and its own aspect ratio.
// Portrait images (ratio < 1) produce narrower tiles; landscape (ratio > 1)
// produce wider ones. The strip height is fixed by the outer aspect-ratio
// container — tile width = strip height × ratio, keeping the image proportional.
// Tiles without a src show the placeholder bg colour.
type Tile = {
  bg: string;
  src?: string;
  /** width ÷ height — e.g. 0.75 for a 3:4 portrait, 1.5 for a 3:2 landscape.
   *  Defaults to 1 (square) when omitted. */
  ratio?: number;
  /** Alt text for the first (non-duplicated) copy of the tile. */
  alt: string;
};

// NOTE: the alt strings are best-effort subject names read off the filenames —
// Shazif to verify/replace them with the real artwork titles.
const TILES: Tile[] = [
  {
    bg: "var(--brand-gray)",
    src: "/crafts/0-salmanmosque.jpg",
    ratio: 1,
    alt: "Illustration of King Salman Mosque, Malé",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/1-libaas.jpg",
    ratio: 0.8072,
    alt: "Illustration of a traditional Maldivian libaas dress",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/2-saildhoani.jpg",
    ratio: 0.8,
    alt: "Illustration of a sailing dhoni",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/3-nostalgia.jpg",
    ratio: 1,
    alt: "Illustration titled Nostalgia",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/4-manta.jpg",
    ratio: 1,
    alt: "Illustration of a manta ray",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/5-islamiccentre.jpg",
    ratio: 1,
    alt: "Illustration of the Islamic Centre, Malé",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/6-clownfish.jpg",
    ratio: 1,
    alt: "Illustration of a clownfish",
  },
  {
    bg: "var(--brand-gray)",
    src: "/crafts/7-redsqurelfish.jpg",
    ratio: 0.8,
    alt: "Illustration of a red squirrelfish",
  },
];

// The track is TILES twice over so the -50% translate loops seamlessly. Only
// the first copy is real content; the duplicate is decorative, so it is
// aria-hidden with an empty alt and screen readers hear each artwork once.
// `ProtectedImage` needs a `position: relative; overflow: hidden` parent —
// that's the tile div itself.
function ArtworkTile({ tile, duplicate }: { tile: Tile; duplicate: boolean }) {
  return (
    <div
      aria-hidden={duplicate || undefined}
      className="relative mr-4 h-full shrink-0 overflow-hidden rounded-sm"
      style={{
        aspectRatio: tile.ratio ?? 1,
        backgroundColor: tile.bg,
      }}
    >
      {tile.src && (
        <ProtectedImage
          src={tile.src}
          alt={duplicate ? "" : tile.alt}
          fill
          sizes="(max-width: 768px) 30vw, 20vw"
          className="object-cover"
        />
      )}
    </div>
  );
}

export function ArtworkStrip() {
  return (
    <section className="bg-semantic-surface-primary py-20 md:py-36">
      <div className="flex flex-col gap-10">
        {/* Only the heading block reveals on scroll. The strip stays outside
            BlurReveal so it is painted from the server HTML — it is the
            heaviest image block on the page and must not wait on JS. */}
        <BlurReveal>
          <Container>
            <div className="flex flex-col gap-4">
              <h2 className="text-h2 text-brand-black max-w-[870px]">
                Artwork and other things{" "}
                <br className="hidden md:inline" />
                I do in my free time
              </h2>
              <HorizontalRule />
            </div>
          </Container>
        </BlurReveal>

        {/* Strip — full-bleed. Mobile uses a 3:2 ratio (~250px on 375px screens);
            desktop switches to the panoramic 1484:483 (≈3:1) from Figma. */}
        <div className="relative w-full overflow-hidden aspect-[3/2] md:aspect-[1484/483]">
          <Marquee
            className="absolute inset-0 overflow-hidden"
            trackClassName="absolute inset-y-0 left-0 flex h-full w-fit animate-artwork-ticker"
          >
            {TILES.map((tile, i) => (
              <ArtworkTile key={`a-${i}`} tile={tile} duplicate={false} />
            ))}
            {TILES.map((tile, i) => (
              <ArtworkTile key={`b-${i}`} tile={tile} duplicate />
            ))}
          </Marquee>

          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-semantic-surface-primary via-semantic-surface-primary/30 to-transparent md:w-32"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-semantic-surface-primary via-semantic-surface-primary/30 to-transparent md:w-32"
          />
        </div>
      </div>
    </section>
  );
}
