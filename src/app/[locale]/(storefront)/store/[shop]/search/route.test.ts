import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

async function redirectFor(query: string) {
  const request = new NextRequest(
    `http://localhost:3000/store/kesari-oven/search${query}`,
  );
  const response = await GET(request, {
    params: Promise.resolve({ locale: "en", shop: "kesari-oven" }),
  });
  return {
    status: response.status,
    location: response.headers.get("location"),
  };
}

describe("old search-page links", () => {
  it("go to the shop's page, with the search kept", async () => {
    expect(await redirectFor("?q=pav&available=1")).toEqual({
      status: 308,
      location: "http://localhost:3000/store/kesari-oven?q=pav&available=1",
    });
  });

  it("go to the category's page when one was chosen", async () => {
    expect(
      (await redirectFor("?sort=price-asc&category=breads&q=pav")).location,
    ).toBe(
      "http://localhost:3000/store/kesari-oven/c/breads?q=pav&sort=price-asc",
    );
  });

  it("drop what they don't understand", async () => {
    expect(
      (await redirectFor("?category=Bad..Slug&sort=cheapest")).location,
    ).toBe("http://localhost:3000/store/kesari-oven");
  });
});
