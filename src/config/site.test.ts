import { describe, expect, it } from "vitest";
import { z } from "zod";
import { site } from "./site";

describe("site", () => {
  it("has a name to show", () => {
    expect(site.name.trim()).not.toBe("");
  });

  it("has a support address that is a real email address", () => {
    expect(z.email().safeParse(site.supportEmail).success).toBe(true);
  });
});
