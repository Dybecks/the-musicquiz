import { describe, expect, it } from 'vitest';
import { QUIET, qrPath } from './qr';

describe('qrPath', () => {
  const link = 'https://dybecks.github.io/the-musicquiz/?join=ABCD';

  it('leaves the white edge a camera needs on every side', () => {
    const { size, path } = qrPath(link);
    const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)/g)].map((m) => m.slice(1).map(Number));
    expect(Math.min(...runs.map(([x]) => x))).toBe(QUIET);
    expect(Math.min(...runs.map(([, y]) => y))).toBe(QUIET);
    expect(Math.max(...runs.map(([x, , w]) => x + w))).toBe(size - QUIET);
    expect(Math.max(...runs.map(([, y]) => y + 1))).toBe(size - QUIET);
  });

  it('starts with the seven dark modules of a corner square', () => {
    expect(qrPath(link).path.startsWith(`M${QUIET} ${QUIET}h7v1h-7z`)).toBe(true);
  });

  it('differs for another game code', () => {
    expect(qrPath(link).path).not.toBe(qrPath(link.replace('ABCD', 'ABCE')).path);
  });
});
