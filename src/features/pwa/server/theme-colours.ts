import "server-only";
// The page background of each theme, read from tokens.css (the only place
// colours are written), for the places that need a literal colour rather
// than a CSS variable: the manifest's colours and the `theme-color` meta tag
// (the phone's status bar and title bar). Read once per server process.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveToken, themeVariables } from "@/styles/token-catalogue";

const themes = themeVariables(
  await readFile(join(process.cwd(), "src/styles/tokens.css"), "utf8"),
);

export const themeBackgrounds = {
  light: resolveToken(themes.light, "background"),
  dark: resolveToken(themes.dark, "background"),
};
