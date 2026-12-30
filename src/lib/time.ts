export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whole seconds as minutes and seconds: 75 → "1:15". */
export const minutesSeconds = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
