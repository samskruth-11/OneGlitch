import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ThemeMenuView } from "./theme-menu";

// The props-only view, as for ThemeToggle: a pick shows in the Actions
// panel instead of changing the theme. The trigger's sun/moon follows the
// toolbar's Theme menu (it reads data-theme on <html>).
const meta = preview.meta({
  title: "Theme/ThemeMenu",
  component: ThemeMenuView,
  tags: ["autodocs"],
  args: { onChange: fn() },
  argTypes: {
    value: {
      control: "inline-radio",
      options: ["light", "dark", "system"],
    },
  },
});

/** Keyboard only: open, move to Dark, choose; focus returns to the button. */
export const System = meta.story({
  args: { value: "system" },
  play: async ({ args, canvas }) => {
    const trigger = canvas.getByRole("button", { name: "Theme" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");

    await expect(
      await screen.findByRole("menuitemradio", { name: "System" }),
    ).toBeChecked();
    // Focus starts on the first item (Light); one step down is Dark.
    await userEvent.keyboard("{ArrowDown}{Enter}");

    await expect(args.onChange).toHaveBeenCalledWith("dark");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await expect(trigger).toHaveFocus();
  },
});

/** Before hydration: the menu works, but nothing is ticked yet. */
export const BeforeHydration = meta.story({
  args: { value: undefined, defaultOpen: true },
  play: async () => {
    const items = await screen.findAllByRole("menuitemradio");
    await expect(items).toHaveLength(3);
    for (const item of items) await expect(item).not.toBeChecked();
  },
});

/** Open from the start, so the accessibility check runs on the open menu. */
export const Open = meta.story({ args: { value: "dark", defaultOpen: true } });
