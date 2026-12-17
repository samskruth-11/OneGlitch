import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SearchField } from "./search-field";

function renderField(value: string, onValueChange = vi.fn()) {
  render(
    <SearchField
      id="search"
      label="Search this shop"
      clearLabel="Clear search"
      value={value}
      onValueChange={onValueChange}
    />,
  );
  return onValueChange;
}

describe("SearchField", () => {
  it("is a search box named by its (hidden) label", () => {
    renderField("");
    const field = screen.getByRole("searchbox", { name: "Search this shop" });
    expect(field).toHaveAttribute("placeholder", "Search this shop");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reports every change", () => {
    const onValueChange = renderField("");
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "pav" },
    });
    expect(onValueChange).toHaveBeenCalledWith("pav");
  });

  it("clears with its button and puts the cursor back", () => {
    const onValueChange = renderField("pav");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onValueChange).toHaveBeenCalledWith("");
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });
});
