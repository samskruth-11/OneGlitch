import { describe, expect, it } from "vitest";
import { serviceWorkerHeaders } from "./service-worker-headers";

const header = (key: string) =>
  serviceWorkerHeaders().find((h) => h.key === key)?.value;

describe("serviceWorkerHeaders", () => {
  it("makes the browser ask for a new worker on every visit", () => {
    expect(header("Cache-Control")).toBe("no-cache");
  });

  it("serves the worker as JavaScript", () => {
    expect(header("Content-Type")).toBe(
      "application/javascript; charset=utf-8",
    );
  });

  it("gives the worker a policy that allows only our own origin", () => {
    expect(header("Content-Security-Policy")).toBe(
      "default-src 'self'; script-src 'self'",
    );
  });
});
