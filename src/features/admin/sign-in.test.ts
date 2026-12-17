import { afterEach, describe, expect, it, vi } from "vitest";
import { type SignInDeps, signIn } from "./sign-in";

const VALID = { email: " owner@example.com ", password: " secret pass " };

function fakeAuth(
  answer: Awaited<ReturnType<SignInDeps["signInWithPassword"]>>,
  allowed = true,
) {
  return {
    allowAttempt: vi.fn(async () => allowed),
    signInWithPassword: vi.fn(async () => answer),
  };
}

afterEach(() => vi.restoreAllMocks());

describe("signIn", () => {
  it("asks our rate limit first, with the trimmed email", async () => {
    const auth = fakeAuth({ error: null });
    await signIn(VALID, auth);
    expect(auth.allowAttempt).toHaveBeenCalledWith("owner@example.com");
  });

  it("refuses without asking Supabase when the limit is reached", async () => {
    const auth = fakeAuth({ error: null }, false);
    await expect(signIn(VALID, auth)).resolves.toEqual({
      ok: false,
      reason: "too-many",
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("refuses when the limit can't be checked (fails closed)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const auth = {
      ...fakeAuth({ error: null }),
      allowAttempt: vi.fn(async () => {
        throw new Error("allow_sign_in failed");
      }),
    };
    await expect(signIn(VALID, auth)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("signs in with the trimmed email and the password as typed", async () => {
    const auth = fakeAuth({ error: null });
    await expect(signIn(VALID, auth)).resolves.toEqual({ ok: true });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "owner@example.com",
      password: " secret pass ",
    });
  });

  it("refuses bad input before asking Supabase, with a message per field", async () => {
    const auth = fakeAuth({ error: null });
    await expect(
      signIn({ email: "not-an-email", password: "" }, auth),
    ).resolves.toEqual({
      ok: false,
      reason: "invalid",
      fieldErrors: {
        email: "Enter an email like name@example.com.",
        password: "Enter your password.",
      },
    });
    await expect(signIn("junk", auth)).resolves.toMatchObject({
      reason: "invalid",
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it.each(["invalid_credentials", "email_not_confirmed"])(
    "gives one message for a wrong email or password (%s)",
    async (code) => {
      await expect(
        signIn(VALID, fakeAuth({ error: { code, status: 400 } })),
      ).resolves.toEqual({ ok: false, reason: "wrong-credentials" });
    },
  );

  it("says so when there were too many tries", async () => {
    await expect(
      signIn(VALID, fakeAuth({ error: { code: "over_request_rate_limit" } })),
    ).resolves.toEqual({ ok: false, reason: "too-many" });
    await expect(
      signIn(VALID, fakeAuth({ error: { status: 429 } })),
    ).resolves.toEqual({ ok: false, reason: "too-many" });
  });

  it("logs only the code, never the email, when Supabase fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      signIn(VALID, fakeAuth({ error: { code: "unexpected_failure" } })),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });
    expect(log).toHaveBeenCalledWith("sign-in: failed (unexpected_failure)");
    expect(JSON.stringify(log.mock.calls)).not.toContain("owner@example.com");
  });

  it("turns a network failure into 'unavailable'", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const auth = {
      allowAttempt: vi.fn(async () => true),
      signInWithPassword: vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    };
    await expect(signIn(VALID, auth)).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});
