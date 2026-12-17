// /terms: the terms of use (DECISIONS 2026-12-13 "Legal pages").
import { LegalPageView } from "@/features/legal/components/legal-page";
import { legalMetadata } from "@/features/legal/metadata";

export const generateMetadata = () => legalMetadata("terms");

export default function TermsPage() {
  return <LegalPageView page="terms" />;
}
