// Waits until React has hydrated an element, before a test presses it.
//
// Why: the server's HTML shows buttons before their JavaScript runs. A press
// that early is held by React and replayed once the page hydrates (seen with
// the CPU slowed 6×: the stepper appeared 100–240 ms later, focus on "One
// more"). But under a heavy parallel run (8 workers), the add-to-cart test
// once saw the stepper appear with focus left behind: a replay in the middle
// of hydration. These tests check the page once it's interactive, so they
// wait for that first.
//
// How: React keeps each hydrated element's props on the DOM node under a key
// starting with "__reactProps$". That name is React's own, not a public API;
// if a React release renames it, this wait times out and says so, and the
// fix is here, in one place.
import { expect, type Locator } from "@playwright/test";

export async function expectHydrated(element: Locator) {
  await expect
    .poll(
      () =>
        element.evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith("__reactProps$")),
        ),
      { message: "React hasn't hydrated this element" },
    )
    .toBe(true);
}
