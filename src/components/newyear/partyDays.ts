/** From 27 December to 3 January in Sweden, every year: the first pages have fireworks, and the New Year quiz can be started. */
export const isNewYearSeason = (now = new Date()) => {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(now).slice(5);
  return day >= '12-27' || day <= '01-03';
};
