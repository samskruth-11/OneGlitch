// A mailto: link, optionally with the subject filled in ("Add my shop to
// OneGlitch"), so the email arrives already saying what it's about. The
// subject is percent-encoded: a space or "&" would otherwise end it early.
export function mailtoHref(email: string, subject?: string): string {
  const base = `mailto:${email}`;
  return subject ? `${base}?subject=${encodeURIComponent(subject)}` : base;
}
