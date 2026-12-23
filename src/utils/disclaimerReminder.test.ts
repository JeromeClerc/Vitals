import { describe, expect, it } from 'vitest';
import { isDisclaimerDue } from './disclaimerReminder';

const now = Date.parse('2026-12-22T12:00:00Z');

describe('isDisclaimerDue', () => {
  it("affiche l'avertissement s'il n'a jamais été fermé", () => {
    expect(isDisclaimerDue(null, now)).toBe(true);
  });

  it('le masque pendant 15 jours après la fermeture', () => {
    expect(isDisclaimerDue('2026-12-22T12:00:00Z', now)).toBe(false);
    expect(isDisclaimerDue('2026-12-07T12:00:01Z', now)).toBe(false);
  });

  it('le réaffiche dès le 15e jour', () => {
    expect(isDisclaimerDue('2026-12-07T12:00:00Z', now)).toBe(true);
  });

  it('le réaffiche si la date enregistrée est illisible ou future', () => {
    expect(isDisclaimerDue('n/a', now)).toBe(true);
    expect(isDisclaimerDue('2027-06-01T00:00:00Z', now)).toBe(true);
  });
});
