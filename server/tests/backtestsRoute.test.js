import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRunParams, parseBacktestId } from '../routes/backtests.js';

test('validateRunParams returns normalized defaults for a valid body', () => {
  const params = validateRunParams({});
  assert.equal(params.mode, 'single');
  assert.equal(params.amount, 500);
  assert.equal(params.freq, 'MS');
  assert.equal(params.initialCash, 0);
  assert.equal(params.startDate, null);
  assert.equal(params.endDate, null);
});

test('validateRunParams normalizes freq and numeric strings', () => {
  const params = validateRunParams({ amount: '250', freq: 'w', initialCash: '1000' });
  assert.equal(params.amount, 250);
  assert.equal(params.freq, 'W');
  assert.equal(params.initialCash, 1000);
});

test('validateRunParams rejects non-numeric or negative amounts with 400', () => {
  assert.throws(() => validateRunParams({ amount: 'abc' }), (err) => err.status === 400);
  assert.throws(() => validateRunParams({ amount: NaN }), (err) => err.status === 400);
  assert.throws(() => validateRunParams({ amount: -5 }), (err) => err.status === 400);
  assert.throws(() => validateRunParams({ initialCash: -1 }), (err) => err.status === 400);
});

test('validateRunParams rejects unknown frequencies with 400', () => {
  assert.throws(() => validateRunParams({ freq: 'H' }), (err) => err.status === 400);
  assert.throws(() => validateRunParams({ freq: 'monthly' }), (err) => err.status === 400);
});

test('validateRunParams rejects invalid mode and date formats with 400', () => {
  assert.throws(() => validateRunParams({ mode: 'lump' }), (err) => err.status === 400);
  assert.throws(() => validateRunParams({ startDate: '2020/01/01' }), (err) => err.status === 400);
  assert.throws(() => validateRunParams({ endDate: 'not-a-date' }), (err) => err.status === 400);
});

test('validateRunParams validates rolling window/step formats with 400', () => {
  assert.throws(
    () => validateRunParams({ mode: 'rolling', rollingWindow: '3w' }),
    (err) => err.status === 400
  );
  assert.throws(
    () => validateRunParams({ mode: 'rolling', rollingStep: 'two-years' }),
    (err) => err.status === 400
  );
  const ok = validateRunParams({ mode: 'rolling', rollingWindow: '4y', rollingStep: '1m' });
  assert.equal(ok.mode, 'rolling');
  assert.equal(ok.rollingWindow, '4y');
  assert.equal(ok.rollingStep, '1m');
});

test('parseBacktestId accepts positive integers and rejects anything else with 400', () => {
  assert.equal(parseBacktestId('7'), 7);
  assert.equal(parseBacktestId(42), 42);
  for (const bad of ['abc', '0', '-3', '1.5', '']) {
    assert.throws(() => parseBacktestId(bad), (err) => err.status === 400);
  }
});
