/**
 * tcgapi.dev's daily limit resets at midnight UTC. These helpers show that
 * moment in the phone's own time zone and in plain words.
 */
import { isQuotaError } from './tcgapi';

/** Start of the next UTC day, as a timestamp. */
export function nextReset(now = Date.now()) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

/** e.g. "at 7:00 PM today" or "tomorrow at 1:00 AM", in the phone's time zone. */
export function resetLabel(now = Date.now()) {
  const reset = new Date(nextReset(now));
  const time = reset.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return reset.toDateString() === new Date(now).toDateString() ? `at ${time} today` : `tomorrow at ${time}`;
}

/** Whether a "requests left" count saved at `at` is still from the current limit period. */
export const sameQuotaDay = (at: number | undefined, now = Date.now()) => at != null && nextReset(at) === nextReset(now);

/** Friendly text for running out of requests. */
export function quotaMessage(extra = '') {
  return `You've used today's free card lookups. More are available ${resetLabel()}.${extra ? ` ${extra}` : ''}`;
}

/** Friendly text for any API error, with the quota case reworded. */
export function apiErrorMessage(e: unknown, extra = '') {
  if (isQuotaError(e)) return quotaMessage(extra);
  const msg = e instanceof Error ? e.message : 'Network error.';
  return `${msg}${extra ? ` ${extra}` : ''}`;
}
