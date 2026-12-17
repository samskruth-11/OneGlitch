// The admin header's account corner: who is signed in, and Sign out.
// A Server Component: the sign-out button is a plain form posting to the
// server action, so it works before (or without) JavaScript. Renders
// nothing when signed out (the sign-in page). Reads the session, so the
// layout puts it in a Suspense boundary.
import { LogOut } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { signOutAction } from "../server/auth-actions";
import { getAdminUser } from "../server/admin-session";

export async function AdminAccount() {
  const user = await getAdminUser();
  if (!user) return null;
  const [t, locale] = await Promise.all([
    getTranslations("AdminSignIn"),
    getLocale(),
  ]);

  return (
    <form action={signOutAction} className="flex items-center gap-3">
      {/* The action can't look the language up itself (auth-actions.ts). */}
      <input type="hidden" name="locale" value={locale} />
      {user.email && (
        <span className="hidden max-w-48 truncate text-sm text-muted-foreground md:inline">
          {user.email}
        </span>
      )}
      <Button type="submit" variant="ghost">
        <LogOut aria-hidden />
        {t("signOut")}
      </Button>
    </form>
  );
}
