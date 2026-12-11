import { deriveCoatLengths, deriveSizeBand, foldText } from '../domain/derive';
import { formatRelativeTime } from '../domain/time';
import { backoffDelay, HttpError, isRetryable, OfflineError } from '../api/retry';

const r = (min: number, max: number) => ({ min, max });

describe('deriveSizeBand', () => {
  const none = { maleWeight: null, femaleWeight: null, maleHeight: null, femaleHeight: null };
  it('buckets by weight midpoint average', () => {
    expect(deriveSizeBand({ ...none, maleWeight: r(2, 3), femaleWeight: r(2, 3) })).toBe('small');
    expect(deriveSizeBand({ ...none, maleWeight: r(15, 20) })).toBe('medium');
    expect(deriveSizeBand({ ...none, maleWeight: r(25, 35) })).toBe('large');
    expect(deriveSizeBand({ ...none, maleWeight: r(55, 75), femaleWeight: r(45, 65) })).toBe('giant');
  });
  it('falls back to height, then null', () => {
    expect(deriveSizeBand({ ...none, maleHeight: r(20, 28) })).toBe('small');
    expect(deriveSizeBand({ ...none, maleHeight: r(70, 80) })).toBe('giant');
    expect(deriveSizeBand(none)).toBeNull();
  });
});

describe('deriveCoatLengths', () => {
  it('finds every bucket mentioned', () => {
    expect(deriveCoatLengths({ length: 'short to medium', type: 'double' })).toEqual(['short', 'medium']);
    expect(deriveCoatLengths({ length: 'Long', type: null })).toEqual(['long']);
    expect(deriveCoatLengths({ length: 'short', type: 'wire' })).toEqual(['wire', 'short']);
    expect(deriveCoatLengths({ length: null, type: null })).toEqual([]);
  });
});

describe('foldText', () => {
  it('lower-cases and strips diacritics', () => {
    expect(foldText('  Schäferhund Épagneul ')).toBe('schaferhund epagneul');
  });
});

describe('formatRelativeTime', () => {
  const now = 1_000_000_000_000;
  it('formats', () => {
    expect(formatRelativeTime(now - 10_000, now)).toBe('just now');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5 minutes ago');
    expect(formatRelativeTime(now - 2 * 3_600_000, now)).toBe('2 hours ago');
    expect(formatRelativeTime(now - 3_600_000, now)).toBe('1 hour ago');
    expect(formatRelativeTime(now - 3 * 86_400_000, now)).toBe('3 days ago');
  });
});

describe('retry policy', () => {
  it('backs off exponentially, capped, with jitter in [exp/2, exp]', () => {
    expect(backoffDelay(0, 500, 8000, () => 0)).toBe(250);
    expect(backoffDelay(0, 500, 8000, () => 1)).toBe(500);
    expect(backoffDelay(3, 500, 8000, () => 1)).toBe(4000);
    expect(backoffDelay(10, 500, 8000, () => 1)).toBe(8000);
  });
  it('retries only transient failures', () => {
    expect(isRetryable(new HttpError(503, 'x'))).toBe(true);
    expect(isRetryable(new HttpError(429, 'x'))).toBe(true);
    expect(isRetryable(new HttpError(404, 'x'))).toBe(false);
    expect(isRetryable(new OfflineError())).toBe(false);
    expect(isRetryable(new TypeError('Network request failed'))).toBe(true);
  });
});
