// /refunds: refunds and cancellations (DECISIONS 2026-12-13 "Legal pages").
import { LegalPageView } from "@/features/legal/components/legal-page";
import { legalMetadata } from "@/features/legal/metadata";

export const generateMetadata = () => legalMetadata("refunds");

export default function RefundsPage() {
  return <LegalPageView page="refunds" />;
}
