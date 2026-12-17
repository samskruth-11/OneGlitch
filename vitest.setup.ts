import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
// Adds DOM matchers such as toBeInTheDocument() and toHaveAccessibleName().
import "@testing-library/jest-dom/vitest";

// Remove whatever the last test rendered, so tests can't affect each other.
// (Testing Library only does this by itself when test globals are switched on.)
afterEach(() => {
  cleanup();
});
