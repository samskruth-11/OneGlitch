// /admin: the signed-in owner's shops. The proxy has already sent a
// signed-out visitor to the sign-in page; getMyShopsForHome checks again on
// the server and reads through RLS, so it only ever lists the user's own
// shops.
//
// The heading is static; the list needs the session (request data), so it
// sits in a Suspense boundary with card skeletons as the fallback. The list
// has a cache lifetime ("use cache: private", 5 minutes, this browser
// only), so it's part of the prefetched App Shell: coming back to this page
// from a shop's page shows the cards at once (item 6, 14 Dec 2026).
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { getLocale } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";
import { SIGN_IN_PATH } from "@/features/admin/admin-path";
import { MyShops } from "@/features/admin/components/my-shops";
import { getMyShopsForHome } from "@/features/admin/server/admin-session";
import { redirect } from "@/features/i18n/navigation";

export default function AdminHome() {
  const t = useTranslations("Admin");
  return (
    <>
      <h1 className="font-display text-display-md">{t("yourShops")}</h1>
      <Suspense fallback={<ShopsSkeleton label={t("loadingShops")} />}>
        <Shops />
      </Suspense>
    </>
  );
}

async function Shops() {
  const shops = await getMyShopsForHome();
  if (!shops)
    return redirect({ href: SIGN_IN_PATH, locale: await getLocale() });
  return <MyShops className="mt-6" shops={shops} />;
}

function ShopsSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <Skeleton className="h-44 rounded-lg" />
    </div>
  );
}
