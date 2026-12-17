// A legal page's title and description for the browser tab and search
// results, from the same words the page shows (so the two can't differ).
// The root layout's title template adds " · OneGlitch".
import type { Metadata } from "next";
import { getMessages } from "next-intl/server";
import { site } from "@/config/site";
import { parseLegalPage } from "./legal-content";
import type { LegalPage } from "./pages";

export async function legalMetadata(page: LegalPage): Promise<Metadata> {
  const messages = await getMessages();
  const content = parseLegalPage(messages.Legal.pages[page], {
    name: site.name,
    email: site.supportEmail,
  });
  return { title: content.title, description: content.description };
}
