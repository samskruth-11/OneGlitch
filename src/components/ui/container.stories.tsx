import preview from "../../../.storybook/preview";
import { Container } from "./container";

const meta = preview.meta({
  title: "UI/Container",
  component: Container,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
});

/**
 * The content column: 16px margins on phones, 24px from 640px, 1024px wide
 * at most. Resize the canvas to see the margins change.
 */
export const Default = meta.story({
  render: () => (
    <Container className="py-6">
      <div className="rounded-md bg-muted p-4 text-base text-body">
        Header, main and footer all start at this left edge.
      </div>
    </Container>
  ),
});

/** The landing and legal pages: 1152px at most, 40px margins from 1024px. */
export const Wide = meta.story({
  render: () => (
    <Container width="wide" className="py-6">
      <div className="rounded-md bg-muted p-4 text-base text-body">
        Room for the landing page&rsquo;s headlines and shop photos.
      </div>
    </Container>
  ),
});
