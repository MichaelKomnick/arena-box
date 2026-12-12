/** Dates and times as the app words them (on the phone's own locale). */

/** "just now", "5 min ago", "3 h ago", "2 days ago", or a date for older times. */
export function timeAgo(at: number, now = Date.now()) {
  const min = Math.round((now - at) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Section heading for a day: "Today", "Yesterday", or "Tue, Nov 18" (with the year if not this year). */
export function dayLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

/** "3:41 PM" */
export const timeLabel = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Group items (newest first) into day sections for a SectionList. */
export function byDay<T extends { at: number }>(items: T[]) {
  const out: { title: string; count: number; data: T[] }[] = [];
  for (const e of items) {
    const title = dayLabel(e.at);
    let sec = out[out.length - 1];
    if (!sec || sec.title !== title) out.push((sec = { title, count: 0, data: [] }));
    sec.data.push(e);
    sec.count += 1;
  }
  return out;
}

/** "Dec 12, 3:41 PM" (with the year if not this year). */
export function dateTimeLabel(at: number) {
  const d = new Date(at);
  const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  return `${date}, ${timeLabel(at)}`;
}

/**
 * The phone's local time when Cloudflare's free daily limits reset (midnight UTC), e.g. "7:00 PM".
 * Trading shares those limits across every ArenaBox player.
 */
export function dailyResetLabel(now = Date.now()) {
  const d = new Date(now);
  return timeLabel(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
}
