import { describe, expect, it } from 'vitest';
import { resolveSwipeIndex } from './swipe';

const slow = { count: 3, durationMs: 1000, width: 400 };

describe('resolveSwipeIndex', () => {
  it('passe à la page suivante / précédente selon le sens du geste', () => {
    expect(resolveSwipeIndex({ ...slow, index: 0, deltaX: -150 })).toBe(1);
    expect(resolveSwipeIndex({ ...slow, index: 1, deltaX: 150 })).toBe(0);
  });

  it('reste sur la page si le geste lent est trop court', () => {
    expect(resolveSwipeIndex({ ...slow, index: 1, deltaX: -60 })).toBe(1);
  });

  it('accepte un geste court mais rapide', () => {
    expect(resolveSwipeIndex({ ...slow, index: 1, deltaX: -60, durationMs: 80 })).toBe(2);
  });

  it('ignore un tremblement du doigt même rapide', () => {
    expect(resolveSwipeIndex({ ...slow, index: 1, deltaX: -12, durationMs: 5 })).toBe(1);
  });

  it('ne dépasse pas la première ni la dernière page', () => {
    expect(resolveSwipeIndex({ ...slow, index: 0, deltaX: 300 })).toBe(0);
    expect(resolveSwipeIndex({ ...slow, index: 2, deltaX: -300 })).toBe(2);
  });
});
