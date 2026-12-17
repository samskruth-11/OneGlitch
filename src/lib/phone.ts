/**
 * A 10-digit Indian mobile number as people write it: "98765 43210". The
 * checkout stores 10 digits (customerSchema); anything else is shown as it
 * is rather than guessed at.
 */
export function formatMobile(phone: string): string {
  return /^\d{10}$/.test(phone)
    ? `${phone.slice(0, 5)} ${phone.slice(5)}`
    : phone;
}
