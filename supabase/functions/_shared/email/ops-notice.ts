// The daily notice (migration ops_notice): one email to the person who
// looks after the system, saying how many things in the database wait for
// someone to look. It is switched off in the database until an address is
// set there (ops_notice_state.send_to); while it is off, the claim below
// returns nothing and this file does nothing else.
//
// sendOpsNotice(), in order:
//   1. claim (claim_ops_notice). No row → "none": switched off, already
//      sent today, claimed within the last hour, or nothing to report.
//      A row: the address, the day (IST) and three counts.
//   2. Build the message: the counts and where to look. Counts only:
//      nothing about a customer, an order or an amount. From "<app name>"
//      <RECEIPT_FROM_EMAIL>; Idempotency-Key 'ops-notice/<day>', so Resend
//      delivers one notice a day whatever happens here.
//   3. Send. Sent → finish (finish_ops_notice) records the day. Resend's
//      409 (this day's key was already used with other counts: an earlier
//      try was delivered and its finish was lost) → finish too. Any other
//      failure → "not_sent": nothing is recorded, and a sweep an hour or
//      more later, or tomorrow's request, claims it again.
// Never throws: a notice that can't be claimed, sent or finished must not
// turn a sweep that sent its emails into a failed request.
// Logs: the outcome code only, never the address.
import { site } from "../site.ts";
import {
  emailDocument,
  esc,
  LABEL,
  PARAGRAPH,
  SERIF,
  EMAIL_COLOURS as c,
} from "./email-parts.ts";
import type { Rpc } from "./outbox-db.ts";
import { sender } from "./outbox.ts";
import type { EmailMessage, SendOutcome } from "./resend.ts";

export type OpsNotice = {
  sendTo: string;
  /** The day the notice is for, in IST: 'YYYY-MM-DD'. */
  date: string;
  unreviewedPayments: number;
  failedEmails: number;
  failedJobs: number;
};

export type OpsNoticeDeps = {
  /** claim_ops_notice: the notice due now, or null. */
  claim: () => Promise<OpsNotice | null>;
  /** finish_ops_notice: that day's notice was sent. */
  finish: (date: string) => Promise<void>;
  send: (message: EmailMessage) => Promise<SendOutcome>;
  /** RECEIPT_FROM_EMAIL: an address on the domain verified in Resend. */
  fromAddress: string;
  log?: (line: string) => void;
};

export type OpsNoticeResult = "none" | "sent" | "not_sent";

// Resend's 409: this key was used in the last 24 hours with another body.
const ALREADY_SENT_CODE = "invalid_idempotent_request";

export async function sendOpsNotice({
  claim,
  finish,
  send,
  fromAddress,
  log = console.log,
}: OpsNoticeDeps): Promise<OpsNoticeResult> {
  try {
    const notice = await claim();
    if (!notice) return "none";
    const outcome = await send({
      from: sender(site.name, fromAddress),
      to: notice.sendTo,
      ...opsNoticeEmail(notice),
      idempotencyKey: `ops-notice/${notice.date}`,
    });
    if (outcome.status !== "sent" && outcome.code !== ALREADY_SENT_CODE) {
      log(`email-outbox: daily notice not sent (${outcome.code})`);
      return "not_sent";
    }
    await finish(notice.date);
    log("email-outbox: daily notice sent");
    return "sent";
  } catch {
    log("email-outbox: daily notice skipped (database error)");
    return "not_sent";
  }
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The three lines of the notice: what waits, and where to find it. */
function noticeLines(n: OpsNotice) {
  return [
    {
      count: n.unreviewedPayments,
      what: `${plural(n.unreviewedPayments, "payment", "payments")} that matched no order, came in twice, or came for a closed order`,
      where: "unmatched_payment_events, rows with no reviewed_at",
    },
    {
      count: n.failedEmails,
      what: `${plural(n.failedEmails, "email", "emails")} that failed for good in the last 3 days`,
      where: "email_outbox, status 'failed'",
    },
    {
      count: n.failedJobs,
      what: `${plural(n.failedJobs, "failed run", "failed runs")} of a scheduled job in the last day`,
      where: "cron.job_run_details, status 'failed'",
    },
  ];
}

const PAYMENTS_NOTE =
  "Each payment row can be real money: find it in Razorpay, settle it, then set the row's reviewed_at so it stops being counted.";
const FOOTER =
  "No customer details are in this email. It is sent at most once a day, and only when there is something to look at.";

/** The notice's subject and its HTML and plain-text bodies. */
export function opsNoticeEmail(notice: OpsNotice) {
  const lines = noticeLines(notice);
  const total = lines.reduce((sum, line) => sum + line.count, 0);
  const subject = `${site.name}: ${plural(total, "thing needs", "things need")} a look`;
  const intro = `Daily check for ${notice.date} (IST). Waiting in the database for someone to look:`;

  const text = [
    intro,
    "",
    ...lines.map((line) => `- ${line.what} (${line.where})`),
    "",
    PAYMENTS_NOTE,
    "",
    FOOTER,
  ].join("\n");

  const rows = `<tr><td style="padding:32px 28px 0;">
<h1 style="margin:0;font-family:${SERIF};font-size:30px;line-height:1.15;font-weight:400;color:${c.foreground};">${esc(subject)}</h1>
<p style="${PARAGRAPH}margin-top:12px;">${esc(intro)}</p>
</td></tr>
${lines
  .map(
    (line) => `<tr><td style="padding:16px 28px 0;">
<p style="${PARAGRAPH}color:${c.foreground};">${esc(line.what)}</p>
<p style="${LABEL}margin-top:4px;">${esc(line.where)}</p>
</td></tr>`,
  )
  .join("\n")}
<tr><td style="padding:24px 28px 0;">
<p style="${PARAGRAPH}">${esc(PAYMENTS_NOTE)}</p>
</td></tr>
<tr><td style="padding:28px;">
<p style="${LABEL}border-top:1px solid ${c.border};padding-top:20px;">${esc(FOOTER)}</p>
</td></tr>`;

  return {
    subject,
    text,
    html: emailDocument({ subject, preview: intro, rows }),
  };
}

/** The notice's two database calls, given any caller of Postgres functions. */
export function opsNoticeDatabase(
  rpc: Rpc,
): Pick<OpsNoticeDeps, "claim" | "finish"> {
  return {
    async claim() {
      const { data, error } = await rpc("claim_ops_notice", {});
      if (error) throw new Error(`claim_ops_notice failed (${error.code})`);
      return toNotice(data);
    },
    async finish(date) {
      const { error } = await rpc("finish_ops_notice", { notice_date: date });
      if (error) throw new Error(`finish_ops_notice failed (${error.code})`);
    },
  };
}

/** claim_ops_notice's answer: no row, or one. Another shape throws. */
export function toNotice(data: unknown): OpsNotice | null {
  if (!Array.isArray(data)) throw new Error("claim_ops_notice: not a list");
  if (data.length === 0) return null;
  const r = (
    typeof data[0] === "object" && data[0] !== null ? data[0] : {}
  ) as Record<string, unknown>;
  const counts = [r.unreviewed_payments, r.failed_emails, r.failed_jobs];
  if (
    typeof r.send_to !== "string" ||
    typeof r.notice_date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(r.notice_date) ||
    !counts.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0)
  ) {
    throw new Error("claim_ops_notice: a row of another shape");
  }
  return {
    sendTo: r.send_to,
    date: r.notice_date,
    unreviewedPayments: r.unreviewed_payments as number,
    failedEmails: r.failed_emails as number,
    failedJobs: r.failed_jobs as number,
  };
}
