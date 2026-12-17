import { describe, expect, it } from "vitest";
import { parseLegalPage, splitOnEmail } from "./legal-content";

const values = { name: "OneGlitch", email: "support@oneglitch.tech" };

const raw = {
  title: "Privacy policy",
  description: "How {name} uses your details.",
  summary: "We collect only what a shop needs.",
  sections: [
    {
      heading: "Who else sees your details",
      blocks: [
        "Write to {email}.",
        {
          list: [{ lead: "Supabase", text: "stores orders." }, "A plain item."],
        },
      ],
    },
  ],
};

describe("parseLegalPage", () => {
  it("fills in the app's name and email", () => {
    const page = parseLegalPage(raw, values);
    expect(page.description).toBe("How OneGlitch uses your details.");
    expect(page.sections[0]?.blocks[0]).toBe(
      "Write to support@oneglitch.tech.",
    );
  });

  it("keeps lists, with an optional bold lead per item", () => {
    const page = parseLegalPage(raw, values);
    expect(page.sections[0]?.blocks[1]).toEqual({
      list: [{ lead: "Supabase", text: "stores orders." }, "A plain item."],
    });
  });

  it("refuses a page without sections, so a broken file fails loudly", () => {
    expect(() => parseLegalPage({ ...raw, sections: [] }, values)).toThrow();
  });
});

describe("splitOnEmail", () => {
  it("cuts the text around each email address", () => {
    expect(
      splitOnEmail("Write to support@oneglitch.tech today.", values.email),
    ).toEqual(["Write to ", values.email, " today."]);
  });

  it("leaves text without the address whole", () => {
    expect(splitOnEmail("Nothing here.", values.email)).toEqual([
      "Nothing here.",
    ]);
  });
});
