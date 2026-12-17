import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { site } from "@/config/site";
import { NotFoundView } from "./not-found-view";

const homeLabel = `Go to ${site.name}’s home page`;

const meta = preview.meta({
  title: "Shell/NotFoundView",
  component: NotFoundView,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    title: "We couldn’t find that page",
    description:
      "The link may be old or mistyped, or the shop may have closed its page.",
    home: { label: homeLabel, href: "/" },
  },
});

/** Both 404 pages: the page's only heading and one way home. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: /couldn’t find/ }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: homeLabel })).toHaveAttribute(
      "href",
      "/",
    );
  },
});
