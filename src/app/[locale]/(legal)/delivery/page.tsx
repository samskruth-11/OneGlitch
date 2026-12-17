// /delivery: the delivery policy (DECISIONS 2026-12-13 "Legal pages").
import { LegalPageView } from "@/features/legal/components/legal-page";
import { legalMetadata } from "@/features/legal/metadata";

export const generateMetadata = () => legalMetadata("delivery");

export default function DeliveryPage() {
  return <LegalPageView page="delivery" />;
}
