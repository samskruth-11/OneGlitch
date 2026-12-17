// LegalPageView: one legal page (privacy, terms, refunds, delivery): the
// list of all four with this one marked, then the page itself: title, the
// date it was last changed, a two-line "In short", and its sections.
//
// A Server Component. The words come from en.json (Legal.pages.<page>),
// read whole with useMessages() and checked by parseLegalPage, which fills
// in the app's name and support email from src/config/site.ts. The email
// becomes a mailto: link wherever it appears.
//
// Layout: on phones the list is a row of pills above the title; from
// 1024px it's a column on the left that stays in view (sticky) while the
// page scrolls. The text column is about 70 characters wide, for reading.
import { useMessages, useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";
import { Link } from "@/features/i18n/navigation";
import { MAIN_ID } from "@/features/shell/components/skip-link";
import { mailtoHref } from "@/lib/mailto";
import {
  type LegalBlock,
  parseLegalPage,
  splitOnEmail,
} from "../legal-content";
import { LEGAL_PAGES, type LegalPage, legalPath } from "../pages";

const NAV_TITLE_ID = "legal-list-title";
const TITLE_ID = "legal-title";

/** Text with the support email turned into a link. */
function Text({ children }: { children: string }) {
  return splitOnEmail(children, site.supportEmail).map((part, index) =>
    part === site.supportEmail ? (
      <a
        key={index}
        href={mailtoHref(site.supportEmail)}
        className="rounded-sm text-foreground underline underline-offset-4 hover:decoration-2"
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string") {
    return (
      <p className="text-lg leading-relaxed text-body">
        <Text>{block}</Text>
      </p>
    );
  }
  return (
    <ul className="list-disc space-y-1.5 pl-5.5 marker:text-muted-foreground">
      {block.list.map((item) => (
        <li
          key={typeof item === "string" ? item : item.lead}
          className="text-lg leading-relaxed text-body"
        >
          {typeof item === "string" ? (
            <Text>{item}</Text>
          ) : (
            <>
              <strong className="font-semibold text-foreground">
                {item.lead}
              </strong>{" "}
              <Text>{item.text}</Text>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function LegalPageView({ page }: { page: LegalPage }) {
  const t = useTranslations("Legal");
  // The page's whole block of words (sections and lists, not single
  // messages), checked and filled in by parseLegalPage.
  const messages = useMessages();
  const content = parseLegalPage(messages.Legal.pages[page], {
    name: site.name,
    email: site.supportEmail,
  });

  return (
    <Container
      as="main"
      id={MAIN_ID}
      width="wide"
      className="flex-1 pt-6 pb-20 sm:pt-10 lg:pb-28"
    >
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-16">
        <nav
          aria-labelledby={NAV_TITLE_ID}
          className="lg:sticky lg:top-8 lg:col-span-3 lg:self-start"
        >
          <p id={NAV_TITLE_ID} className="pb-3 text-sm text-muted-foreground">
            {t("listTitle")}
          </p>
          <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {LEGAL_PAGES.map((other) => (
              <li key={other}>
                <Link
                  href={legalPath(other)}
                  aria-current={other === page ? "page" : undefined}
                  className="inline-flex min-h-11 items-center rounded-full border px-4 text-sm text-body transition-colors duration-(--duration-fast) ease-standard hover:bg-secondary hover:text-foreground aria-[current=page]:border-transparent aria-[current=page]:bg-brand-soft aria-[current=page]:font-medium aria-[current=page]:text-brand-soft-foreground lg:-ml-4 lg:border-transparent lg:text-base"
                >
                  {t(`pages.${other}.title`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <article aria-labelledby={TITLE_ID} className="max-w-2xl lg:col-span-9">
          <h1 id={TITLE_ID} className="font-display text-display-section">
            {content.title}
          </h1>
          <p className="mt-4 text-sm text-muted-foreground">{t("updated")}</p>
          <div className="mt-9 mb-12 rounded-md border bg-card p-6 text-card-foreground sm:px-7">
            <p className="text-sm font-semibold">{t("inShort")}</p>
            <p className="mt-1.5 text-lg leading-relaxed">{content.summary}</p>
          </div>
          <div className="flex flex-col gap-11">
            {content.sections.map((section) => (
              <section key={section.heading} className="flex flex-col gap-3">
                <h2 className="font-display text-display-md">
                  {section.heading}
                </h2>
                {section.blocks.map((block, index) => (
                  <Block key={index} block={block} />
                ))}
              </section>
            ))}
          </div>
        </article>
      </div>
    </Container>
  );
}
