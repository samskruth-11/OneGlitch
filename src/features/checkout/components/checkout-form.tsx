"use client";

// CheckoutForm: who is ordering and where it goes (name, mobile, email for
// the receipt, then the address as four fields: flat/house, street and
// area, an optional landmark, PIN code). It only collects and checks the
// fields; what happens on submit is the caller's (`onSubmit`), so stories
// and tests pass a fake and the page passes the real order call. The form
// never joins the address: the server does (checkout-schema.ts).
//
// How a submit runs, in order:
//   1. React Hook Form checks the fields with customerSchema, the same Zod
//      schema the server action uses. A bad field shows its message under
//      it and the first one gets focus; nothing is sent.
//   2. onSubmit gets the checked values (trimmed, phone reduced to 10
//      digits). While it runs the button says "Placing your order…", and a
//      second press is ignored, so one tap can't place two orders.
//   3. onSubmit answers with an outcome: field messages from the server go
//      under their fields (first one focused), and a message about the
//      whole order shows above the button as an alert. No outcome: done.
// After the first submit, a field is checked again on every change, so a
// message goes away as soon as it's fixed (React Hook Form's default).
// onSubmit must not reject: the caller turns failures into a message.
import { useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  CUSTOMER_FIELDS,
  type Customer,
  type CustomerField,
  type CustomerInput,
  customerSchema,
} from "../checkout-schema";

/** What the caller reports back after a submit. */
export type CheckoutFormOutcome = {
  fieldErrors?: Partial<Record<CustomerField, string>>;
  /** About the whole order (sold out, try again): shown above the button. */
  message?: string;
};

type CheckoutFormProps = {
  onSubmit: (customer: Customer) => Promise<CheckoutFormOutcome | void>;
  /** The button's words ("Pay ₹85"); "Place order" when not given. */
  submitLabel?: string;
  /** Starting values (stories). */
  defaultValues?: Partial<CustomerInput>;
};

export function CheckoutForm({
  onSubmit,
  submitLabel,
  defaultValues,
}: CheckoutFormProps) {
  const t = useTranslations("Checkout");
  // Ids of this form's own: Next.js keeps a page you leave in the document,
  // hidden, so two forms can be there at once (another shop's checkout, the
  // sign-in page's "email"), and a fixed id would tie a label to the wrong
  // form's field.
  const formId = useId();
  const [message, setMessage] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: "",
      phone: "",
      email: "",
      house: "",
      street: "",
      landmark: "",
      pinCode: "",
      ...defaultValues,
    },
  });

  const submit = handleSubmit(async (customer) => {
    setMessage(null);
    const outcome = await onSubmit(customer);
    if (!outcome) return;
    // In the schema's order, which is the form's: the first wrong field on
    // screen is the one that gets focus.
    const wrong = CUSTOMER_FIELDS.filter(
      (field) => outcome.fieldErrors?.[field],
    );
    wrong.forEach((field, index) =>
      setError(
        field,
        { type: "server", message: outcome.fieldErrors?.[field] },
        { shouldFocus: index === 0 },
      ),
    );
    if (outcome.message) setMessage(outcome.message);
  });

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        // A second press while the first is still being sent does nothing.
        if (isSubmitting) event.preventDefault();
        else void submit(event);
      }}
    >
      <Field
        id={`${formId}-name`}
        label={t("nameLabel")}
        error={errors.name?.message}
      >
        <Input autoComplete="name" {...register("name")} />
      </Field>
      <Field
        id={`${formId}-phone`}
        label={t("phoneLabel")}
        hint={t("phoneHint")}
        error={errors.phone?.message}
      >
        <Input type="tel" autoComplete="tel" {...register("phone")} />
      </Field>
      <Field
        id={`${formId}-email`}
        label={t("emailLabel")}
        hint={t("emailHint")}
        error={errors.email?.message}
      >
        {/* type="email" brings the @ keyboard on phones; spellcheck off, as
            for any address. */}
        <Input
          type="email"
          autoComplete="email"
          spellCheck={false}
          {...register("email")}
        />
      </Field>
      {/* The address as four fields in one named group: a screen reader says
          "Delivery address" once, on entering it. The autocomplete names are
          the standard ones, so a phone offers the saved address in one tap. */}
      {/* min-w-0: a fieldset is by default at least as wide as its content,
          which could push the card wider than a narrow phone. */}
      <fieldset className="min-w-0">
        <legend className="mb-4 text-base font-medium text-foreground">
          {t("addressLegend")}
        </legend>
        <div className="flex flex-col gap-5">
          <Field
            id={`${formId}-house`}
            label={t("houseLabel")}
            error={errors.house?.message}
          >
            <Input autoComplete="address-line1" {...register("house")} />
          </Field>
          <Field
            id={`${formId}-street`}
            label={t("streetLabel")}
            error={errors.street?.message}
          >
            <Input autoComplete="address-line2" {...register("street")} />
          </Field>
          {/* One column on a phone; side by side from `sm`, the landmark
              twice the PIN code's width (6 digits need little room). */}
          <div className="grid items-start gap-5 sm:grid-cols-3">
            <Field
              id={`${formId}-landmark`}
              label={t("landmarkLabel")}
              error={errors.landmark?.message}
              className="sm:col-span-2"
            >
              <Input autoComplete="address-line3" {...register("landmark")} />
            </Field>
            <Field
              id={`${formId}-pin-code`}
              label={t("pinCodeLabel")}
              error={errors.pinCode?.message}
            >
              {/* inputMode brings the number pad on phones; the type stays
                  text, so "580 021" can be typed or pasted (the check takes
                  the space out) and nothing is turned into a number. */}
              <Input
                inputMode="numeric"
                autoComplete="postal-code"
                {...register("pinCode")}
              />
            </Field>
          </div>
        </div>
      </fieldset>

      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full">
        {isSubmitting && (
          <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
        )}
        {isSubmitting ? t("submitting") : (submitLabel ?? t("submit"))}
      </Button>
    </form>
  );
}
