import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { site } from "@/config/site";
import messages from "@/features/i18n/messages/en.json";
import { OfflineView } from "./offline-view";

const t = messages.Offline;
const homeLabel = t.home.replace("{app}", site.name);

const meta = preview.meta({
  title: "PWA/OfflineView",
  component: OfflineView,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    title: t.title,
    description: t.description,
    notes: { cart: t.cart, pages: t.pages, needsConnection: t.needsConnection },
    retryLabel: t.retry,
    home: { label: homeLabel, href: "/" },
  },
  // A phone's width (375px, SPEC §8): the offline page is mostly seen on one.
  decorators: [
    (Story) => (
      <div className="mx-auto flex min-h-[640px] w-[375px] flex-col bg-background">
        <Story />
      </div>
    ),
  ],
});

/** The page itself: one heading, what still works, two ways forward. */
export const Phone = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: t.title }),
    ).toBeVisible();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
    await expect(canvas.getByRole("button", { name: t.retry })).toBeVisible();
    await expect(canvas.getByRole("link", { name: homeLabel })).toHaveAttribute(
      "href",
      "/",
    );
  },
});

/**
 * The dark theme (axe checks contrast in both). "Try again" calls
 * `location.reload()`, which a real browser won't let a story replace: its
 * unit test (offline-view.test.tsx) and the e2e check (pwa.spec.ts) cover it.
 */
export const PhoneDark = meta.story({
  globals: { theme: "dark" },
});
