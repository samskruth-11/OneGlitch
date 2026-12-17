import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { site } from "@/config/site";
import { ErrorView, useLogError } from "./error-view";

describe("ErrorView", () => {
  it("says what went wrong and retries on request", () => {
    const onRetry = vi.fn();
    render(
      <ErrorView
        title="Something went wrong"
        description="This page didn’t load."
        onRetry={onRetry}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Something went wrong" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("link", { name: `Go to ${site.name}’s home page` }),
    ).toHaveAttribute("href", "/");
  });
});

describe("useLogError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs the digest only, never the message", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("phone 98450 12345 rejected"), {
      digest: "1234567",
    });

    renderHook(() => useLogError(error, "Shop page"));

    expect(log).toHaveBeenCalledWith("Shop page failed to render", {
      digest: "1234567",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("98450");
  });
});
