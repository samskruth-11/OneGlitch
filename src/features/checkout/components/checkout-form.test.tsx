import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import { type CheckoutFormOutcome, CheckoutForm } from "./checkout-form";

const HOUSE = "Flat / house no. and building";
const field = (name: string) => screen.getByRole("textbox", { name });
const type = (name: string, value: string) =>
  fireEvent.change(field(name), { target: { value } });
const placeOrder = () =>
  fireEvent.click(screen.getByRole("button", { name: "Place order" }));

function fillIn() {
  type("Your name", "  Asha Rao ");
  type("Mobile number", "+91 98765-43210");
  type("Email", " asha@example.com ");
  type(HOUSE, " 12, Sai Residency");
  type("Street and area", "2nd Cross,  Vidyanagar ");
  type("Landmark (optional)", "Near the bus stop");
  type("PIN code", "580 021");
}

describe("CheckoutForm", () => {
  it("checks the fields first: messages, focus on the first, nothing sent", async () => {
    const onSubmit = vi.fn();
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    placeOrder();

    await waitFor(() => expect(field("Your name")).toHaveFocus());
    expect(field("Your name")).toHaveAccessibleDescription("Enter your name.");
    expect(field("Mobile number")).toBeInvalid();
    expect(field("Email")).toBeInvalid();
    expect(field(HOUSE)).toHaveAccessibleDescription(
      "Enter your flat or house number.",
    );
    expect(field("Street and area")).toHaveAccessibleDescription(
      "Enter your street and area.",
    );
    expect(field("PIN code")).toHaveAccessibleDescription(
      "Enter your PIN code.",
    );
    // The one field that may stay empty.
    expect(field("Landmark (optional)")).not.toBeInvalid();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("asks for the address as four fields in one named group", () => {
    renderWithIntl(<CheckoutForm onSubmit={vi.fn()} />);

    const group = screen.getByRole("group", { name: "Delivery address" });
    const fields = within(group).getAllByRole("textbox");
    expect(fields.map((input) => input.getAttribute("autocomplete"))).toEqual([
      "address-line1",
      "address-line2",
      "address-line3",
      "postal-code",
    ]);
    // A number pad on phones, but still text: "580 021" can be typed.
    expect(field("PIN code")).toHaveAttribute("inputmode", "numeric");
    expect(field("PIN code")).not.toHaveAttribute("type", "number");
  });

  it("says what's wrong with a PIN code that isn't one", async () => {
    renderWithIntl(<CheckoutForm onSubmit={vi.fn()} />);

    fillIn();
    type("PIN code", "58002");
    placeOrder();

    await waitFor(() => expect(field("PIN code")).toHaveFocus());
    expect(field("PIN code")).toHaveAccessibleDescription(
      "Enter a 6-digit PIN code, like 580021.",
    );
  });

  it("gives two forms in one document ids of their own", () => {
    renderWithIntl(
      <>
        <CheckoutForm onSubmit={vi.fn()} />
        <CheckoutForm onSubmit={vi.fn()} />
      </>,
    );

    const ids = screen.getAllByRole("textbox").map((input) => input.id);
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
    // Each label still names its own form's field.
    expect(screen.getAllByRole("textbox", { name: "PIN code" })).toHaveLength(
      2,
    );
  });

  it("asks for the email as an email, for the receipt", () => {
    renderWithIntl(<CheckoutForm onSubmit={vi.fn()} />);
    expect(field("Email")).toHaveAttribute("type", "email");
    expect(field("Email")).toHaveAttribute("autocomplete", "email");
    expect(field("Email")).toHaveAccessibleDescription(
      "We email your receipt here.",
    );
  });

  it("sends the checked values: trimmed, phone cut to 10 digits", async () => {
    const onSubmit = vi.fn(async () => undefined);
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    fillIn();
    placeOrder();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Asha Rao",
      phone: "9876543210",
      email: "asha@example.com",
      // The four fields, each cleaned to one line; joining is the server's.
      house: "12, Sai Residency",
      street: "2nd Cross, Vidyanagar",
      landmark: "Near the bus stop",
      pinCode: "580021",
    });
  });

  it("sends an empty landmark as an empty text, not a missing field", async () => {
    const onSubmit = vi.fn(async () => undefined);
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    fillIn();
    type("Landmark (optional)", "  ");
    placeOrder();

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ landmark: "" }),
    );
  });

  it("puts the server's field messages under their fields", async () => {
    const onSubmit = vi.fn(async (): Promise<CheckoutFormOutcome> => ({
      fieldErrors: { phone: "Enter a 10-digit Indian mobile number." },
    }));
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    fillIn();
    placeOrder();

    await waitFor(() => expect(field("Mobile number")).toHaveFocus());
    expect(field("Mobile number")).toBeInvalid();
    expect(field("Mobile number")).toHaveAccessibleDescription(
      /^Enter a 10-digit Indian mobile number\./,
    );
    expect(field("Your name")).not.toBeInvalid();
  });

  it("puts each address field's server message under its own field, the first focused", async () => {
    const onSubmit = vi.fn(async (): Promise<CheckoutFormOutcome> => ({
      // Not in the form's order, on purpose: the form's order decides focus.
      fieldErrors: {
        pinCode: "Enter a 6-digit PIN code, like 580021.",
        landmark: "Use at most 100 characters.",
        street: "Enter your street and area.",
      },
    }));
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    fillIn();
    placeOrder();

    await waitFor(() => expect(field("Street and area")).toHaveFocus());
    expect(field("Street and area")).toHaveAccessibleDescription(
      "Enter your street and area.",
    );
    expect(field("Landmark (optional)")).toHaveAccessibleDescription(
      "Use at most 100 characters.",
    );
    expect(field("PIN code")).toHaveAccessibleDescription(
      "Enter a 6-digit PIN code, like 580021.",
    );
    expect(field(HOUSE)).not.toBeInvalid();
  });

  it("shows a message about the whole order as an alert", async () => {
    const onSubmit = vi.fn(async (): Promise<CheckoutFormOutcome> => ({
      message: "Plum cake sold out just now.",
    }));
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    fillIn();
    placeOrder();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Plum cake sold out just now.",
    );
  });

  it("ignores a second press while the order is being sent", async () => {
    let finish = () => {};
    const onSubmit = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    renderWithIntl(<CheckoutForm onSubmit={onSubmit} />);

    fillIn();
    placeOrder();
    const busy = await screen.findByRole("button", {
      name: "Placing your order…",
    });
    fireEvent.click(busy);
    // Checking the fields is async, so a second call would come a moment
    // later: wait for it before counting.
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(onSubmit).toHaveBeenCalledOnce();

    await act(async () => finish());
    expect(screen.getByRole("button", { name: "Place order" })).toBeVisible();
  });

  it("clears a message as soon as the field is fixed", async () => {
    renderWithIntl(<CheckoutForm onSubmit={vi.fn()} />);

    placeOrder();
    await waitFor(() => expect(field("Your name")).toBeInvalid());

    type("Your name", "Asha");
    await waitFor(() => expect(field("Your name")).not.toBeInvalid());
  });
});
