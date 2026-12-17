"use client";

// The sign-in form wired to the real server action, for the sign-in page.
// `next` (the admin page the owner was sent from) rides along so the action
// can work out where to go (afterSignInPath checks it). On success the
// action answers with that place and this component navigates there with
// next-intl's router (keeps the language); replace(), so Back doesn't
// return to the sign-in form.
import { useRouter } from "@/features/i18n/navigation";
import { signInAction } from "../server/auth-actions";
import { SignInForm } from "./sign-in-form";

export function SignInPanel({ next }: { next: string | null }) {
  const router = useRouter();
  return (
    <SignInForm
      onSubmit={async (values) => {
        const result = await signInAction(values, next);
        if (result.ok) router.replace(result.redirectTo);
        return result;
      }}
    />
  );
}
