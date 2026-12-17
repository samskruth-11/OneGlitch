import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import NotFound from "@/app/[locale]/not-found";
import { site } from "@/config/site";
import { renderWithIntl } from "@/features/i18n/test-utils";

describe("Not-found page", () => {
  it("says what happened as the page's heading and offers a way home", () => {
    renderWithIntl(<NotFound />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "We couldn’t find that page",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: `Go to ${site.name}’s home page` }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByRole("main")).toBeInTheDocument();
  });
});
