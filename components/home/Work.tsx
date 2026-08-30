import { Container } from "@/components/layout/Container";
import { HorizontalRule } from "@/components/ui/HorizontalRule";
import { WorkGrid } from "@/components/case-study/WorkGrid";
import { BlurReveal } from "@/components/motion/BlurReveal";
import { OutlineButton } from "@/components/ui/OutlineButton";
import { getHomeFeatured } from "@/lib/case-studies";

export async function Work() {
  const items = await getHomeFeatured();

  return (
    <section className="relative -mt-6 overflow-hidden rounded-t-[24px] bg-semantic-surface-primary py-16 md:py-36">
      <Container>
        <div className="flex flex-col gap-10">
          {/* Heading + rule reveal as a unit. The grid below handles its own
              per-card right-to-left stagger via CardReveal. */}
          <BlurReveal>
            <div className="flex flex-col gap-4">
              <h2 className="text-h2 max-w-[870px] text-brand-black">
                While design is more than meets the eye, here&apos;s the visible part.
              </h2>
              <HorizontalRule />
            </div>
          </BlurReveal>
          {/* Section heading above is an h2, so the cards are h3. */}
          <WorkGrid items={items} cardHeadingLevel="h3" />
          <BlurReveal>
            <div className="flex justify-center">
              <OutlineButton href="/work">View More Work</OutlineButton>
            </div>
          </BlurReveal>
        </div>
      </Container>
    </section>
  );
}
