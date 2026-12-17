// SkipLink: the first thing in every page's header, hidden until a keyboard
// user tabs to it. It jumps to the page's <main id="main">, so they don't
// pass the header's links and buttons on every page.
//
// While focused it covers the top of the bar, so no half-hidden header
// shows around it; the next Tab moves on and the bar is back.

/** The id of each page's <main>, the skip link's target. */
export const MAIN_ID = "main";

export function SkipLink({ label = "Skip to content" }: { label?: string }) {
  return (
    <a
      href={`#${MAIN_ID}`}
      className="sr-only rounded-full bg-primary text-base font-medium text-primary-foreground focus:not-sr-only focus:absolute focus:inset-x-2 focus:top-2 focus:z-50 focus:flex focus:h-12 focus:items-center focus:justify-center"
    >
      {label}
    </a>
  );
}
