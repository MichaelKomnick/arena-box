/** Most line breaks allowed in a row in card text (the source data has long runs of them). */
const MAX_LINE_BREAKS = 1;

/** Card text for display: trailing spaces removed and runs of line breaks capped. */
export function tidyText(value: unknown): string {
  return String(value)
    .replace(/[ \t]+\n/g, '\n')
    .replace(new RegExp(`\\n{${MAX_LINE_BREAKS + 1},}`, 'g'), '\n'.repeat(MAX_LINE_BREAKS))
    .trim();
}
