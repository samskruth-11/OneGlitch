// Storybook: a workshop where each component is built, documented and
// checked on its own, outside the app (DECISIONS, 2026-12-05).
// The framework is Next.js with the Vite builder: it fakes the parts of
// Next.js a component may use (next/font, next/image, next/navigation), so
// components render here exactly as in the app.
import { defineMain } from "@storybook/nextjs-vite/node";
import tailwindcss from "@tailwindcss/vite";
import { mergeConfig } from "vite";

export default defineMain({
  framework: "@storybook/nextjs-vite",
  // No usage data sent to Storybook (same choice as Next.js telemetry in CI).
  core: { disableTelemetry: true },
  // Stories sit next to their component: theme-toggle.stories.tsx.
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  addons: [
    // A documentation page per component, built from its stories and props.
    "@storybook/addon-docs",
    // Runs axe on every story and lists accessibility problems in a panel.
    "@storybook/addon-a11y",
    // Runs every story as a Vitest test in real Chromium (vitest.config.mts);
    // also adds a "Run tests" button in Storybook's sidebar.
    "@storybook/addon-vitest",
  ],
  // The app compiles Tailwind with Turbopack (next.config.ts). Storybook
  // builds with Vite, so it needs Tailwind's Vite plugin to turn
  // globals.css and tokens.css into the same CSS.
  viteFinal: (config) => mergeConfig(config, { plugins: [tailwindcss()] }),
});
