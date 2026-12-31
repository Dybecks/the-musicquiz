const swedishDate = (now: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(now);

/** New Year's Eve and New Year's Day 2026: the days the greeting shows. */
const PARTY_DAYS = ['2026-12-31', '2027-01-01'];

export const isPartyDay = (now = new Date()) => PARTY_DAYS.includes(swedishDate(now));

/** From 27 December to 3 January every year: the first pages have fireworks, and the New Year quiz can be started. */
export const isNewYearSeason = (now = new Date()) => {
  const day = swedishDate(now).slice(5);
  return day >= '12-27' || day <= '01-03';
};
