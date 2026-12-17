// A legal page's words, as en.json holds them (Legal.pages.<page>): a title,
// a description for search results, a two-line "In short", and sections
// of paragraphs and lists. Long, structured text, so the page reads the
// whole block (next-intl's useMessages) and checks it here with Zod: a typo
// in the file (a missing heading, no sections) fails the build instead of
// showing a half-empty page.
//
// The words say {name} and {email} instead of "OneGlitch" and the support
// address, so both come from src/config/site.ts like everywhere else.
import { z } from "zod";

const listItemSchema = z.union([
  z.string(),
  z.object({ lead: z.string(), text: z.string() }),
]);

const blockSchema = z.union([
  z.string(),
  z.object({ list: z.array(listItemSchema).min(1) }),
]);

const legalPageSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  summary: z.string().min(1),
  sections: z
    .array(
      z.object({ heading: z.string().min(1), blocks: z.array(blockSchema) }),
    )
    .min(1),
});

export type LegalPageContent = z.infer<typeof legalPageSchema>;
export type LegalBlock = LegalPageContent["sections"][number]["blocks"][number];

type Values = { name: string; email: string };

/** Checks a legal page's words and fills in {name} and {email}. */
export function parseLegalPage(raw: unknown, values: Values): LegalPageContent {
  const page = legalPageSchema.parse(raw);
  const fill = (text: string) =>
    text.replaceAll("{name}", values.name).replaceAll("{email}", values.email);

  return {
    title: fill(page.title),
    description: fill(page.description),
    summary: fill(page.summary),
    sections: page.sections.map((section) => ({
      heading: fill(section.heading),
      blocks: section.blocks.map((block) =>
        typeof block === "string"
          ? fill(block)
          : {
              list: block.list.map((item) =>
                typeof item === "string"
                  ? fill(item)
                  : { lead: fill(item.lead), text: fill(item.text) },
              ),
            },
      ),
    })),
  };
}

/**
 * The text in pieces around each copy of the email address, so the page can
 * turn the address into a mailto: link: "Write to x@y today." →
 * ["Write to ", "x@y", " today."].
 */
export function splitOnEmail(text: string, email: string): string[] {
  return text
    .split(email)
    .flatMap((part, index) => (index === 0 ? [part] : [email, part]))
    .filter((part) => part !== "");
}
