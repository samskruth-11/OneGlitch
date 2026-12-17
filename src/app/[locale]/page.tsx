// The landing page (DECISIONS 2026-12-13 "Landing page"): sections in the
// order a visitor's questions come. What is it (Hero, with the animated
// order slip)? Can I see it (Shops open now)? How does it work (How an
// order travels)? What's in it for a shop (the owners' band, with a board
// to try)? Then the closing line and the footer with the legal pages.
//
// A Server Component, kept thin: each section is its own component in
// src/features/landing. Static: the shop rows come from a cache that's
// prerendered at build time. Only the try-it board and the theme controls
// run in the browser. Nothing here calls the
// app or its shops a demo.
import { productImageUrl } from "@/features/catalog/product-image";
import { Closing } from "@/features/landing/components/closing";
import { Hero } from "@/features/landing/components/hero";
import { OrderJourney } from "@/features/landing/components/order-journey";
import { OwnersSection } from "@/features/landing/components/owners-section";
import { ShopsSection } from "@/features/landing/components/shops-section";
import { SAMPLE_ORDER } from "@/features/landing/sample-order";
import { SiteFooter } from "@/features/shell/components/site-footer";
import { SiteHeader } from "@/features/shell/components/site-header";
import { MAIN_ID } from "@/features/shell/components/skip-link";
import { publicEnv } from "@/lib/env/public";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id={MAIN_ID} className="flex-1">
        <Hero />
        <ShopsSection />
        <OrderJourney
          pickPhoto={productImageUrl(
            publicEnv.NEXT_PUBLIC_SUPABASE_URL,
            SAMPLE_ORDER.lines[0].imagePath,
          )}
        />
        <OwnersSection />
        <Closing />
      </main>
      <SiteFooter />
    </>
  );
}
