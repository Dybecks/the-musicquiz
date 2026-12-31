import { expect, it } from 'vitest';
import { isPartyDay } from './partyDays';

it('shows the greeting on 31 December and 1 January, Swedish time, and never after', () => {
  expect(isPartyDay(new Date('2026-12-30T22:59:00Z'))).toBe(false);
  expect(isPartyDay(new Date('2026-12-30T23:01:00Z'))).toBe(true);
  expect(isPartyDay(new Date('2027-01-01T22:59:00Z'))).toBe(true);
  expect(isPartyDay(new Date('2027-01-01T23:01:00Z'))).toBe(false);
  expect(isPartyDay(new Date('2027-12-31T12:00:00Z'))).toBe(false);
});
