import { describe, expect, it } from "vitest";
import { catalogueTopic } from "./catalogue-topic";

describe("catalogueTopic", () => {
  // The database policy (migration 20261214120000_catalogue_signal) lets
  // shoppers join topics starting with 'catalogue:': this pins the prefix.
  it("is 'catalogue:' and the shop's slug", () => {
    expect(catalogueTopic("kesari-oven")).toBe("catalogue:kesari-oven");
  });

  it("refuses anything that isn't a slug", () => {
    expect(() => catalogueTopic("Kesari Oven")).toThrow();
    expect(() => catalogueTopic("")).toThrow();
    expect(() => catalogueTopic("shop:abc")).toThrow();
  });
});
