"use client";

// SignInForm: an owner's email and password. Like CheckoutForm it only
// collects and checks the fields; what happens on submit is the caller's
// (`onSubmit`): the page passes the server action, stories and tests a fake.
//
// How a submit runs, in order:
//   1. React Hook Form checks the fields with signInSchema, the schema the
//      server uses. A bad field shows its message and the first gets focus.
//   2. onSubmit runs; the button says "Signing in…" and a second press is
//      ignored. On success ({ ok: true }) the caller navigates to the admin,
//      and the button stays busy until the new page arrives.
//   3. A refusal comes back as an outcome: field messages go under their
//      fields, anything else shows above the button as an alert, and the
//      password is cleared and focused so the owner can type it again. If
//      onSubmit throws (offline: the request never left), that counts as
//      "unavailable", so the owner is told instead of the button just
//      flipping back.
//   4. With Cache Components, Next.js doesn't unmount a page you leave: it
//      hides it (React's <Activity>) and keeps its state, to show it again
//      as it was. For this form that meant "Signing in…" and the typed
//      password came back after a sign-out. So when the page is hidden the
//      form empties itself: a layout effect's cleanup runs at that moment
//      (the same fix as QuickViewDialog; 15 Dec 2026).
import { useId, useLayoutEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  type SignInOutcome,
  type SignInValues,
  signInSchema,
} from "../sign-in";

type SignInFormProps = {
  onSubmit: (values: SignInValues) => Promise<SignInOutcome | void>;
  defaultValues?: Partial<SignInValues>;
};

export function SignInForm({ onSubmit, defaultValues }: SignInFormProps) {
  const t = useTranslations("AdminSignIn");
  // Ids of this form's own, not "email": a kept, hidden page can hold a
  // field with the same id (the checkout form's), and a label reaches the
  // first one in the document.
  const formId = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    setFocus,
    reset,
    formState: { errors, isSubmitting: sending },
  } = useForm({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "", ...defaultValues },
  });
  const busy = sending || leaving;

  // Runs its cleanup when Next.js hides this page (see point 4 above) or
  // really unmounts it. `reset` is stable, so this runs once per showing.
  // `shown`: an answer that arrives after the page was hidden must not set
  // "leaving" again (it would be the same stuck button on the next visit).
  const shown = useRef(false);
  useLayoutEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      setLeaving(false);
      setMessage(null);
      reset();
    };
  }, [reset]);

  // Handed to handleSubmit inside the form's onSubmit (an event handler),
  // not here while rendering: it reads the `shown` ref, and refs are for
  // handlers and effects (the react-hooks/refs lint rule).
  async function send(values: SignInValues) {
    setMessage(null);
    let outcome: SignInOutcome | void;
    try {
      outcome = await onSubmit(values);
    } catch {
      // The request never got an answer (offline, a dropped connection).
      outcome = { ok: false, reason: "unavailable" };
    }
    // Signed in: the caller is navigating away. Keep the button busy until
    // the next page replaces this one, so it can't be pressed again.
    if (outcome?.ok && shown.current) setLeaving(true);
    if (!outcome || outcome.ok || !shown.current) return;
    if (outcome.reason === "invalid") {
      const fields = (["email", "password"] as const).filter(
        (field) => outcome.fieldErrors?.[field],
      );
      fields.forEach((field, index) =>
        setError(
          field,
          { type: "server", message: outcome.fieldErrors?.[field] },
          { shouldFocus: index === 0 },
        ),
      );
      return;
    }
    setMessage(t(outcome.reason));
    setValue("password", "");
    setFocus("password");
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        if (busy) event.preventDefault();
        else void handleSubmit(send)(event);
      }}
    >
      <Field
        id={`${formId}-email`}
        label={t("emailLabel")}
        error={errors.email?.message}
      >
        <Input
          type="email"
          autoComplete="username"
          spellCheck={false}
          {...register("email")}
        />
      </Field>
      <Field
        id={`${formId}-password`}
        label={t("passwordLabel")}
        error={errors.password?.message}
      >
        <Input
          type="password"
          autoComplete="current-password"
          {...register("password")}
        />
      </Field>

      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full">
        {busy && (
          <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
        )}
        {busy ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
