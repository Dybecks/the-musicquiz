/** What to show for something that was thrown. */
export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
