// Runs in the browser before any of the app's own code (Next.js's
// instrumentation-client convention), so settings made here apply to every
// module that loads after it.
//
// Zod without eval: when Zod 4 creates an object schema, it tries
// `new Function("")` (inside try/catch) to see whether it may compile a
// faster parser. Our Content-Security-Policy has no 'unsafe-eval'
// (src/config/security-headers.ts), so the browser blocks the attempt and
// reports a CSP violation, even though Zod swallows the error and carries
// on. `jitless` skips the attempt: Zod uses its ordinary parser, which is
// plenty for a cart and a checkout form. Found on 12 Dec 2026 (Step 35):
// the shop and checkout pages raised a silent `script-src` violation.
//
// It must run before any schema is created, because Zod reads the setting
// then; this file is the earliest place in the browser. The server (no
// CSP there) keeps Zod's faster parser.
//
// Why not `import { config } from "zod/v4/core"`: that put 5.5 KB (gzip) of
// Zod on the home page, which otherwise loads none. Zod keeps its settings
// in one object on `globalThis` (core.js: `globalThis.__zod_globalConfig
// ??= {}`), so we fill in the same object, whichever runs first. If a Zod
// release renames it, instrumentation-client.test.ts fails: it reads the
// setting back through Zod's public `config()`.
declare global {
  var __zod_globalConfig: { jitless?: boolean } | undefined;
}

globalThis.__zod_globalConfig = Object.assign(
  globalThis.__zod_globalConfig ?? {},
  { jitless: true },
);

export {};
