// A time as a shopper here reads it: in IST, in Indian style ("11 Dec,
// 6:34 pm", not "Dec 11, 6:34 PM"). The app's locales are languages (en,
// kn, hi); the region is always India, so each becomes en-IN, kn-IN, hi-IN.
// Same zone and style on the server and in the browser, so both render the
// same text.
import { site } from "@/config/site";

export function shopTime(
  value: string | number,
  locale: string,
  { withDay = false } = {},
): string {
  return new Intl.DateTimeFormat(`${locale}-IN`, {
    timeZone: site.timeZone,
    ...(withDay && { day: "numeric", month: "short" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}
