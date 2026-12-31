/** New Year's Eve and New Year's Day in Sweden: the days the whole site has fireworks and the greeting shows. */
const PARTY_DAYS = ['2026-12-31', '2027-01-01'];

export const isPartyDay = (now = new Date()) => PARTY_DAYS.includes(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(now));
