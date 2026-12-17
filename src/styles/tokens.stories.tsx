import preview from "../../.storybook/preview";
import {
  colourTokenNames,
  resolveToken,
  themeVariables,
  typeScale,
} from "./token-catalogue";
import css from "./tokens.css?raw";

// Token pages, built from the text of tokens.css itself (via
// token-catalogue.ts), so they can't drift from the real values: change a
// token and these pages change with it.
const themes = themeVariables(css);
const colours = colourTokenNames(css);
const steps = typeScale(css);

const th = "py-2 pr-6 text-left font-medium text-muted-foreground";
const td = "border-t py-3 pr-6 align-middle";

function ColourTable() {
  return (
    <table className="w-full max-w-3xl border-collapse text-sm">
      <caption className="mb-4 text-left text-base text-body">
        Semantic colours. Swatches follow the toolbar&apos;s Theme menu; the
        values are both themes&apos;. Class: <code>bg-</code>,{" "}
        <code>text-</code> or <code>border-</code> + the name.
      </caption>
      <thead>
        <tr>
          <th scope="col" className={th}>
            Swatch
          </th>
          <th scope="col" className={th}>
            Token
          </th>
          <th scope="col" className={th}>
            Light
          </th>
          <th scope="col" className={th}>
            Dark
          </th>
        </tr>
      </thead>
      <tbody>
        {colours.map((name) => (
          <tr key={name}>
            <td className={td}>
              {/* An inline style, not a class: Tailwind only builds classes
                  it finds written out in the source, never `bg-${name}`. */}
              <span
                aria-hidden="true"
                className="block size-8 rounded-sm border"
                style={{ background: `var(--${name})` }}
              />
            </td>
            <td className={`${td} font-medium text-foreground`}>
              <code>{name}</code>
            </td>
            <td className={td}>
              <code>{resolveToken(themes.light, name)}</code>
            </td>
            <td className={td}>
              <code>{resolveToken(themes.dark, name)}</code>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TypeTable() {
  return (
    <table className="w-full max-w-4xl border-collapse text-sm">
      <caption className="mb-4 text-left text-base text-body">
        The type scale. Class: <code>text-</code> + the name. Display sizes use{" "}
        <code>font-display</code> (Instrument Serif), the rest Geist.
      </caption>
      <thead>
        <tr>
          <th scope="col" className={th}>
            Name
          </th>
          <th scope="col" className={th}>
            Size / line height
          </th>
          <th scope="col" className={th}>
            Sample
          </th>
        </tr>
      </thead>
      <tbody>
        {steps.map(({ name, size, lineHeight, letterSpacing }) => (
          <tr key={name}>
            <td className={`${td} font-medium text-foreground`}>
              <code>{name}</code>
            </td>
            <td className={`${td} whitespace-nowrap text-muted-foreground`}>
              {size} / {lineHeight ?? "—"}
            </td>
            <td
              className={`${td} text-foreground ${name.startsWith("display") ? "font-display" : "font-sans"}`}
              // Values straight from tokens.css, for the same reason as the
              // colour swatches: no dynamic class names.
              style={{ fontSize: size, lineHeight, letterSpacing }}
            >
              {name.startsWith("display")
                ? "Kesari Oven"
                : "Fresh pav, baked daily"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const meta = preview.meta({
  title: "Design system/Tokens",
  parameters: { layout: "padded" },
});

export const Colours = meta.story({ render: () => <ColourTable /> });

export const Type = meta.story({ render: () => <TypeTable /> });
