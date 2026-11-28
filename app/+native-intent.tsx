/**
 * Links the system opens ArenaBox with. A file sent to ArenaBox (an .arenabox file or a CSV, from
 * AirDrop, Files or Mail) arrives as a file:// link: it opens the Import screen. Everything else
 * (arenabox://trade/123456) is a normal route.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (/^file:/i.test(path)) return `/import?uri=${encodeURIComponent(path)}`;
  return path;
}
