import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { computePlates, describePlates } from '../public/js/plate-math.js';

const ws = (r) => r.plates.map((p) => p.w);

describe('plate calculator', () => {
  test('loads the heaviest plates first (kg)', () => {
    assert.deepEqual(ws(computePlates(100, 20, 'kg')), [25, 15]);
    assert.deepEqual(ws(computePlates(142.5, 20, 'kg')), [25, 25, 10, 1.25]);
    assert.equal(describePlates(computePlates(100, 20, 'kg'), 'kg'), 'Each side: 25 + 15');
  });
  test('pounds use pound plates', () => {
    assert.deepEqual(ws(computePlates(225, 45, 'lb')), [45, 45]);
    assert.deepEqual(ws(computePlates(135, 45, 'lb')), [45]);
  });
  test('empty bar, below the bar and weights that cannot be loaded', () => {
    assert.equal(describePlates(computePlates(20, 20, 'kg'), 'kg'), 'Empty bar');
    assert.equal(computePlates(10, 20, 'kg').belowBar, true);
    const odd = computePlates(101, 20, 'kg');
    assert.deepEqual(ws(odd), [25, 15]);
    assert.equal(odd.remainder, 1);
    assert.match(describePlates(odd, 'kg'), /\+1 kg can't be loaded/);
    assert.deepEqual(ws(computePlates(0, 20, 'kg')), []);
  });
});
