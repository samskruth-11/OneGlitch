// Draws the app's icons (src/features/pwa/app-icon.ts) and writes them as
// PNG files: the manifest's icons in public/icons/ and the iPhone home
// screen icon at src/app/apple-icon.png. The files are committed; run this
// again only when the look changes (a new brand colour, a logo):
//
//   node scripts/make-pwa-icons.mts
//
// In order:
//   1. Reads the light theme's brand colours from tokens.css (the only place
//      colours are written), so the icons can't drift from the app.
//   2. Renders the Lucide "Store" icon, the one the storefront uses for
//      shops, to SVG with React's server renderer, at the size and place
//      glyphBox gives for each shape.
//   3. Wraps it in the icon's background (appIconSvg) and turns the SVG into
//      a PNG with sharp (already a dependency: next/image uses it).
// No fonts are involved (shapes only), so every machine draws the same pixels.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Store } from "lucide-react";
import sharp from "sharp";
import {
  APP_ICONS,
  appIconSvg,
  glyphBox,
} from "../src/features/pwa/app-icon.ts";
import { resolveToken, themeVariables } from "../src/styles/token-catalogue.ts";

const tokens = themeVariables(
  await readFile("src/styles/tokens.css", "utf8"),
).light;
const background = resolveToken(tokens, "brand");
const foreground = resolveToken(tokens, "brand-foreground");

for (const { file, size, shape } of APP_ICONS) {
  const { side, offset } = glyphBox(size, shape);
  const glyph = renderToStaticMarkup(
    createElement(Store, {
      size: side,
      x: offset,
      y: offset,
      color: foreground,
    }),
  );
  const svg = appIconSvg({ size, shape, background, glyph });
  await mkdir(dirname(file), { recursive: true });
  // Apple icons must have no transparent pixels; `flatten` makes sure.
  const image = sharp(Buffer.from(svg));
  const png = await (shape === "apple" ? image.flatten({ background }) : image)
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(file, png);
  console.log(`${file}  ${size}×${size}  ${shape}  ${png.length} B`);
}
