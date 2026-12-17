// Reads the text of tokens.css (the only place tokens are written) and lists
// what it defines. The contrast test and the Storybook token pages both use
// it, so neither keeps its own copy of a colour or a size.
//
// The shapes in tokens.css it relies on:
//   :root { --name: value; }                 light theme (several blocks)
//   [data-theme="dark"] { --name: value; }   dark theme, layered over light
//   --color-NAME: var(--NAME);               a colour Tailwind makes classes for
//   --text-NAME: 15px;  or  clamp(...)       a type size, with optional
//   --text-NAME--line-height: 1.5;           line height and letter spacing

export type ThemeName = "light" | "dark";
export type Variables = Record<string, string>;

export type TypeStep = {
  name: string;
  size: string;
  lineHeight?: string;
  letterSpacing?: string;
};

// Every `--name: value;` inside the blocks that `blockPattern` matches.
function variablesIn(css: string, blockPattern: RegExp): Variables {
  const vars: Variables = {};
  for (const [, body = ""] of css.matchAll(blockPattern)) {
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
      if (name && value) vars[name] = value.trim();
    }
  }
  return vars;
}

/** The custom properties each theme sees: dark is light with the dark block on top. */
export function themeVariables(css: string): Record<ThemeName, Variables> {
  const light = variablesIn(css, /:root\s*\{([^}]*)\}/g);
  const dark = variablesIn(css, /\[data-theme="dark"\]\s*\{([^}]*)\}/g);
  return { light, dark: { ...light, ...dark } };
}

/** Follows `var(--x)` until it reaches a real value, such as a hex colour. */
export function resolveToken(vars: Variables, name: string): string {
  const value = vars[name];
  if (value === undefined) throw new Error(`Missing token --${name}`);
  const ref = /^var\(--([\w-]+)\)$/.exec(value)?.[1];
  return ref ? resolveToken(vars, ref) : value;
}

/** Semantic colour names in file order (`background`, `foreground`...). */
export function colourTokenNames(css: string): string[] {
  return [...css.matchAll(/--color-([\w-]+):\s*var\(--[\w-]+\);/g)].map(
    ([, name = ""]) => name,
  );
}

/** The type scale in file order, each size with its line height and letter spacing. */
export function typeScale(css: string): TypeStep[] {
  // A size is px or a fluid clamp(); `--text-xs--line-height: 1.35` matches
  // neither.
  return [
    ...css.matchAll(/--text-([a-z0-9-]+):\s*(\d+px|clamp\([^;]+\));/g),
  ].map(([, name = "", size = ""]) => {
    const extra = (suffix: string) =>
      new RegExp(`--text-${name}--${suffix}:\\s*([^;]+);`)
        .exec(css)?.[1]
        ?.trim();
    return {
      name,
      size,
      lineHeight: extra("line-height"),
      letterSpacing: extra("letter-spacing"),
    };
  });
}
