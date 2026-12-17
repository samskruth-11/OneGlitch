// What every story shares: the app's global CSS (tokens and base styles),
// its fonts, a theme menu in the toolbar, the accessibility check, and an
// empty cart at the start of each story.
import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import { definePreview } from "@storybook/nextjs-vite";
import { CART_STORAGE_KEY, useCartStore } from "@/features/cart/cart-store";
// Through the `@/` alias on purpose: proves Storybook resolves it like the app.
import { fontVariables } from "@/styles/fonts";
import "@/app/globals.css";

// next/font gives each font a CSS variable on a class; the app puts those
// classes on <html> in layout.tsx, so Storybook does the same.
document.documentElement.classList.add(...fontVariables.split(" "));

export default definePreview({
  addons: [addonDocs(), addonA11y()],

  // A "Theme" menu in the toolbar, to see any story in either theme.
  globalTypes: {
    theme: {
      description: "Colour theme",
      toolbar: {
        title: "Theme",
        icon: "mirror",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: "light" },

  // The cart is saved in localStorage, and story tests share one browser
  // page, so a story that adds items would leave them for the next one (the
  // header then reads "Cart, 3 items"). Project-level `beforeEach` runs
  // before each file's and each story's own, so a story that needs items
  // still sets them itself.
  beforeEach: () => {
    useCartStore.setState({ carts: {} });
    localStorage.removeItem(CART_STORAGE_KEY);
  },

  decorators: [
    (Story, { globals }) => {
      // The same attribute the app's ThemeProvider sets, so tokens.css
      // switches colours exactly as it does in the app.
      document.documentElement.dataset.theme =
        globals.theme === "dark" ? "dark" : "light";
      return <Story />;
    },
  ],

  parameters: {
    layout: "centered",
    // Accessibility problems count as failures, not warnings, once story
    // tests run (next batch).
    a11y: { test: "error" },
  },
});
