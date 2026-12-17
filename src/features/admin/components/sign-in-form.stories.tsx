import { NextIntlClientProvider } from "next-intl";
import { expect, fn, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { SignInForm } from "./sign-in-form";

const filled = { email: "owner@example.com", password: "a-password" };

const meta = preview.meta({
  title: "Admin/SignInForm",
  component: SignInForm,
  tags: ["autodocs"],
  args: { onSubmit: fn(async () => undefined) },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="w-80 sm:w-96">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

export const Empty = meta.story({});

/** Sign in with nothing filled in: both fields say what they need. */
export const Invalid = meta.story({
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }));
    const email = canvas.getByRole("textbox", { name: "Email" });
    await expect(email).toHaveFocus();
    await expect(email).toHaveAccessibleDescription("Enter your email.");
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
});

/** Wrong email or password: one message for both, password cleared. */
export const WrongPassword = meta.story({
  args: {
    defaultValues: filled,
    onSubmit: fn(async () => ({
      ok: false as const,
      reason: "wrong-credentials" as const,
    })),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "don't match an account",
    );
    await expect(canvas.getByLabelText("Password")).toHaveValue("");
  },
});

/** While Supabase checks the password: one press, one request. */
export const SigningIn = meta.story({
  args: {
    defaultValues: filled,
    onSubmit: fn(() => new Promise<void>(() => {})),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }));
    const busy = await canvas.findByRole("button", { name: "Signing in…" });
    await userEvent.click(busy);
    await expect(args.onSubmit).toHaveBeenCalledOnce();
  },
});
