// /admin/login: the shop owner's email and password.
//
// Rendering, in order:
//   1. The proxy runs first: a signed-in owner never sees this page (sent
//      on to the admin), so it's only ever shown signed out.
//   2. The heading and card are static; the form needs `?next=` from the URL,
//      which is request data, so it streams in a Suspense boundary
//      (cacheComponents) with a skeleton of the same height as fallback.
//   3. The form's words reach the browser in their own provider with only
//      the `AdminSignIn` group.
// No "forgot password" or sign-up: accounts are made by the project's
// owner (DECISIONS 2026-12-12). The admin layout already marks every admin
// page `noindex`.
import type { Metadata } from "next";
import { Suspense } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SignInPanel } from "@/features/admin/components/sign-in-panel";

type Props = PageProps<"/[locale]/admin/login">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminSignIn");
  return { title: t("title") };
}

export default function SignInPage({ searchParams }: Props) {
  const t = useTranslations("AdminSignIn");
  return (
    <div className="mx-auto w-full max-w-sm py-4 sm:py-12">
      <Card className="gap-6 p-6 sm:p-8">
        <CardHeader>
          <h1 className="font-display text-display-sm">{t("title")}</h1>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<FormSkeleton />}>
            <SignInContent searchParams={searchParams} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  );
}

async function SignInContent({ searchParams }: Pick<Props, "searchParams">) {
  const [{ next }, messages] = await Promise.all([searchParams, getMessages()]);
  return (
    <NextIntlClientProvider messages={{ AdminSignIn: messages.AdminSignIn }}>
      <SignInPanel next={typeof next === "string" ? next : null} />
    </NextIntlClientProvider>
  );
}

/** Two labelled fields and the button, at the form's real height. */
function FormSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-5">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-11 w-full" />
        </div>
      ))}
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
