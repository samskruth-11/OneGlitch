// The two typefaces (DECISIONS, 2026-12-05 "Visual direction"):
//   Geist            the interface: buttons, labels, descriptions, numbers.
//   Instrument Serif shop names, product names and prices, at large sizes.
//
// next/font downloads the files at build time and serves them from our own
// domain (no request to Google from the visitor's browser), subsets them to
// Latin, and adds a fallback font with adjusted metrics so text doesn't jump
// when the real font arrives. Each font exposes a CSS variable; tokens.css
// turns those into the `font-sans` and `font-display` classes.
// Latin only: the app is English only (DECISIONS 2026-12-13).
import { Geist, Instrument_Serif } from "next/font/google";

export const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

// One weight exists. Italic is left out: the design doesn't use it.
export const instrumentSerif = Instrument_Serif({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-instrument-serif",
  display: "swap",
});

/** Classes for <html> that define both font variables. */
export const fontVariables = `${geist.variable} ${instrumentSerif.variable}`;
