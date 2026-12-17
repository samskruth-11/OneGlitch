// The web app manifest's content (src/app/manifest.ts serves it at
// /manifest.webmanifest): what a phone needs to install the site as an app,
// with our name, icons and colours. Pure, so its rules are unit-tested.
//
// Browsers offer "Install" / "Add to Home screen" themselves once the
// manifest is valid and the site is on HTTPS. There's no custom install
// button: the Next.js PWA guide advises against one (`beforeinstallprompt`
// isn't cross-browser; Safari on iOS has none).
import type { MetadataRoute } from "next";
import { APP_ICONS } from "./app-icon";

type ManifestOptions = {
  name: string;
  description: string;
  /** The default language: one manifest for the whole site. */
  lang: string;
  /** The light theme's page background: splash screen and title bar. */
  background: string;
};

/** The manifest's icons: the PNGs under public/, by their served path. */
export function manifestIcons(): MetadataRoute.Manifest["icons"] {
  return APP_ICONS.filter((icon) => icon.file.startsWith("public/")).map(
    ({ file, size, shape }) => ({
      src: file.slice("public".length),
      sizes: `${size}x${size}`,
      type: "image/png",
      purpose: shape === "maskable" ? "maskable" : "any",
    }),
  );
}

export function webManifest({
  name,
  description,
  lang,
  background,
}: ManifestOptions): MetadataRoute.Manifest {
  return {
    // `id` names the app for the browser; fixed, so a later change to
    // start_url doesn't make installed copies a different app.
    id: "/",
    name,
    short_name: name,
    description,
    lang,
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: background,
    theme_color: background,
    categories: ["shopping", "food"],
    icons: manifestIcons(),
  };
}
