import Link from "next/link";
import { Container } from "@/components/layout/Container";
import { Pill } from "@/components/ui/Pill";
import { HeroReveal } from "@/components/motion/HeroReveal";

const REVEAL_INTRO = 0;
const REVEAL_PILLS = 0.2;

export function Hero() {
  return (
    <section className="bg-semantic-border-light pt-28 pb-24 md:pb-32">
      <Container className="flex flex-col items-center">
        <div className="flex w-full max-w-[834px] flex-col gap-4">
          <HeroReveal delay={REVEAL_INTRO}>
            {/* The page's only <h1>. Tailwind preflight resets h1 size,
                weight and margin to inherit/0, so .text-h3 alone decides
                the rendering — visually identical to the <p> it replaced. */}
            <h1 className="text-h3 text-brand-black">
              I&apos;m{" "}
              {/* Orange text on the #e8e6e1 hero is only 1.9:1 — fails WCAG AA.
                  The ink is black and the accent survives as the underline
                  (and as the hover colour, where the link is deliberate). */}
              <Link
                href="/about"
                className="text-brand-black underline decoration-brand-accent-orange decoration-2 underline-offset-4 transition-colors hover:text-brand-accent-orange"
              >
                Shazif
              </Link>
              {", "}a multidisciplinary designer with over ten years of
              experience. Specialized in crafting Brand Identities, Interface &
              Experience Designs and Illustrations
            </h1>
          </HeroReveal>

          <HeroReveal delay={REVEAL_PILLS}>
            <div className="flex flex-wrap items-start gap-x-[10px] gap-y-[8px]">
              <Pill>BRAND IDENTITY</Pill>
              <Pill>UI/UX</Pill>
              <Pill>WEB</Pill>
              <Pill>ILLUSTRATION</Pill>
            </div>
          </HeroReveal>
        </div>
      </Container>
    </section>
  );
}
