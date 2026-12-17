import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OfflineView } from "./offline-view";

const props = {
  title: "You’re offline",
  description: "This page needs an internet connection.",
  notes: {
    cart: "Your cart is safe on this device.",
    pages: "Shop pages you’ve opened before still open.",
    needsConnection: "Checkout needs a connection.",
  },
  retryLabel: "Try again",
  home: { label: "Go home", href: "/kn" },
};

describe("OfflineView", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("says the shopper is offline and what still works", () => {
    render(<OfflineView {...props} />);

    expect(
      screen.getByRole("heading", { level: 1, name: "You’re offline" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual([
      props.notes.cart,
      props.notes.pages,
      props.notes.needsConnection,
    ]);
    expect(screen.getByRole("link", { name: "Go home" })).toHaveAttribute(
      "href",
      "/kn",
    );
  });

  it("reloads the page that failed on Try again", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    render(<OfflineView {...props} />);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(reload).toHaveBeenCalledOnce();
  });
});
