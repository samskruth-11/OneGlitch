import { describe, expect, it } from "vitest";
import { mailtoHref } from "./mailto";

describe("mailtoHref", () => {
  it("is a plain mailto link without a subject", () => {
    expect(mailtoHref("support@oneglitch.tech")).toBe(
      "mailto:support@oneglitch.tech",
    );
  });

  it("encodes the subject, so spaces and symbols survive", () => {
    expect(mailtoHref("support@oneglitch.tech", "Add my shop & more?")).toBe(
      "mailto:support@oneglitch.tech?subject=Add%20my%20shop%20%26%20more%3F",
    );
  });
});
