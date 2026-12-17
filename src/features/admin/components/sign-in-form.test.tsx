import { Activity } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { SignInOutcome } from "../sign-in";
import { SignInForm } from "./sign-in-form";

const email = () => screen.getByRole("textbox", { name: "Email" });
// Password inputs have no ARIA role; find it by its label.
const password = () => screen.getByLabelText("Password");
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

function fillIn() {
  fireEvent.change(email(), { target: { value: " owner@example.com " } });
  fireEvent.change(password(), { target: { value: "pass word" } });
}

describe("SignInForm", () => {
  it("checks the fields first: messages, focus on the first, nothing sent", async () => {
    const onSubmit = vi.fn();
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    submit();

    await waitFor(() => expect(email()).toHaveFocus());
    expect(email()).toHaveAccessibleDescription("Enter your email.");
    expect(password()).toHaveAccessibleDescription("Enter your password.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("lets password managers fill it in", () => {
    renderWithIntl(<SignInForm onSubmit={vi.fn()} />);
    expect(email()).toHaveAttribute("autocomplete", "username");
    expect(password()).toHaveAttribute("type", "password");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
  });

  it("sends the trimmed email and the password as typed", async () => {
    const onSubmit = vi.fn(async () => undefined);
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    fillIn();
    submit();

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        email: "owner@example.com",
        password: "pass word",
      }),
    );
  });

  it("shows a refusal, clears the password and puts the cursor there", async () => {
    const onSubmit = vi.fn(async (): Promise<SignInOutcome> => ({
      ok: false,
      reason: "wrong-credentials",
    }));
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    fillIn();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That email and password don't match an account.",
    );
    expect(password()).toHaveValue("");
    expect(password()).toHaveFocus();
    // The email stays (an email input drops the spaces itself).
    expect(email()).toHaveValue("owner@example.com");
  });

  it("puts the server's field messages under their fields", async () => {
    const onSubmit = vi.fn(async (): Promise<SignInOutcome> => ({
      ok: false,
      reason: "invalid",
      fieldErrors: { email: "That email is too long." },
    }));
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    fillIn();
    submit();

    await waitFor(() =>
      expect(email()).toHaveAccessibleDescription("That email is too long."),
    );
    expect(email()).toHaveFocus();
  });

  it("stays busy after signing in, while the next page loads", async () => {
    const onSubmit = vi.fn(async (): Promise<SignInOutcome> => ({ ok: true }));
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    fillIn();
    submit();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    const busy = await screen.findByRole("button", { name: "Signing in…" });
    fireEvent.click(busy);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(
      screen.getByRole("button", { name: "Signing in…" }),
    ).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  // Offline, a server action's request rejects instead of
  // answering; the button used to flip back with nothing said.
  it("says so when the request itself fails (offline)", async () => {
    const onSubmit = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    fillIn();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't sign you in just now.",
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  // Next.js hides the page you leave (React's <Activity>) and
  // keeps its state, so after a sign-out the form came back still saying
  // "Signing in…", with the password still typed in.
  it("starts fresh when its page is hidden and shown again", async () => {
    const onSubmit = vi.fn(async (): Promise<SignInOutcome> => ({ ok: true }));
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <SignInForm onSubmit={onSubmit} />
      </Activity>
    );
    const { rerender } = renderWithIntl(page("visible"));

    fillIn();
    submit();
    await screen.findByRole("button", { name: "Signing in…" });
    rerender(page("hidden"));
    rerender(page("visible"));

    expect(
      await screen.findByRole("button", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(password()).toHaveValue("");
    expect(email()).toHaveValue("");
  });

  it("ignores a second press while signing in", async () => {
    let finish: () => void = () => {};
    const onSubmit = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    renderWithIntl(<SignInForm onSubmit={onSubmit} />);

    fillIn();
    submit();
    const busy = await screen.findByRole("button", { name: "Signing in…" });
    fireEvent.click(busy);
    finish();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  });
});
