import { fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { ThemeToggleView } from "./theme-toggle";

// Stories use the props-only view, not the connected ThemeToggle: each state
// can be shown and changed with controls, and a pick shows up in the
// Actions panel instead of changing the theme. (The connected version would
// also need next-themes, whose inline script React warns about when there's
// no server render, as in Storybook.) To see the colours change, use the
// toolbar's Theme menu.
const meta = preview.meta({
  title: "Theme/ThemeToggle",
  component: ThemeToggleView,
  tags: ["autodocs"],
  args: { onChange: fn() },
  argTypes: {
    value: {
      control: "inline-radio",
      options: ["light", "dark", "system"],
    },
  },
});

export const System = meta.story({ args: { value: "system" } });

export const Light = meta.story({ args: { value: "light" } });

export const Dark = meta.story({ args: { value: "dark" } });

/** Before hydration nothing is selected: the stored choice is still unknown. */
export const BeforeHydration = meta.story({ args: { value: undefined } });

/** The site footer's version: a sun, a moon and a screen, each 44px. Hover
 * one for its name; a screen reader hears it too. */
export const Icons = meta.story({
  args: { value: "light", variant: "icons" },
});

/** Icons, with "System" picked. */
export const IconsSystem = meta.story({
  args: { value: "system", variant: "icons" },
});
