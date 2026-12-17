// The URL the page registers the service worker at, and the build it names.
// Pure (no process.env inside), so both are tested without a deploy.
//
// The worker's file never changes between deploys, so the URL is what tells
// the browser a deploy happened: a new `v` is a new URL, and the browser
// installs a new worker, whose caches are named after it (public/sw.js,
// workerSettings and cacheNames). The languages ride along so the worker
// knows which offline pages to save, from the same list as the app
// (src/features/i18n/routing.ts), with no copy inside the worker.
import { SERVICE_WORKER_PATH } from "./service-worker-headers";

type WorkerUrlOptions = {
  version: string;
  locales: readonly string[];
  defaultLocale: string;
};

export function serviceWorkerUrl({
  version,
  locales,
  defaultLocale,
}: WorkerUrlOptions): string {
  const params = new URLSearchParams({
    v: version,
    locales: locales.join(","),
    default: defaultLocale,
  });
  return `${SERVICE_WORKER_PATH}?${params}`;
}

/** process.env, or any part of it (tests pass just the keys they need). */
type BuildSources = Record<string, string | undefined>;

/**
 * Which build this is, the first one set:
 *   1. VERCEL_DEPLOYMENT_ID: new on every Vercel deploy, even of the same
 *      commit.
 *   2. NEXT_DEPLOYMENT_ID: Next.js's own name for a deployment when it's
 *      hosted elsewhere (node_modules/next/dist/docs/.../deploymentId.md);
 *      a self-hosted deploy sets it to get a fresh worker each time.
 *   3. The commit: VERCEL_GIT_COMMIT_SHA, or GITHUB_SHA (a build in GitHub
 *      Actions, CI included). A redeploy of the same commit keeps its
 *      worker, which is right: the same commit is the same code.
 *   4. "local": a build on a laptop. One worker for all of them, which only
 *      the person testing sees.
 * Read when the root layout is prerendered, so at build time.
 */
export function buildVersion(env: BuildSources): string {
  return (
    env.VERCEL_DEPLOYMENT_ID ||
    env.NEXT_DEPLOYMENT_ID ||
    env.VERCEL_GIT_COMMIT_SHA ||
    env.GITHUB_SHA ||
    "local"
  );
}
