import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ServiceWorkerRegistration } from "./service-worker-registration";

const URL = "/sw.js?v=b1&locales=en&default=en";

function stubWorkers(register = vi.fn().mockResolvedValue({})) {
  vi.stubGlobal("navigator", { ...navigator, serviceWorker: { register } });
  return register;
}

describe("ServiceWorkerRegistration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("registers the worker for the whole site in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const register = stubWorkers();

    render(<ServiceWorkerRegistration url={URL} />);

    expect(register).toHaveBeenCalledWith(URL, {
      scope: "/",
      updateViaCache: "none",
    });
  });

  it("does nothing in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    const register = stubWorkers();

    render(<ServiceWorkerRegistration url={URL} />);

    expect(register).not.toHaveBeenCalled();
  });

  it("leaves the page alone when registration is refused", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubWorkers(vi.fn().mockRejectedValue(new Error("SecurityError")));

    const { container } = render(<ServiceWorkerRegistration url={URL} />);

    await vi.waitFor(() =>
      expect(warn).toHaveBeenCalledWith("Service worker not registered"),
    );
    expect(container).toBeEmptyDOMElement();
  });
});
