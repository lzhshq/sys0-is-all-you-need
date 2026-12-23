import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ONE_LINK_TRUTH,
  fitOneLinkParameters,
  makeOneLinkData,
  predictOneLinkTorque,
  rootMeanSquareError,
} from '../src/one-link-identification-math.js';

test('Householder QR recovers the five coefficients from noiseless rich excitation', () => {
  const rows = makeOneLinkData({ sampleCount: 240, noiseNm: 0 });
  const fit = fitOneLinkParameters(rows);
  fit.parameters.forEach((value, index) => assert.ok(Math.abs(value - ONE_LINK_TRUTH[index]) < 1e-9));
  assert.equal(fit.practicalRank, 5);
  assert.ok(fit.condition < 20);
});

test('fixed seed produces repeatable noisy data and fit', () => {
  const first = fitOneLinkParameters(makeOneLinkData({ noiseNm: 0.08, seed: 4 }));
  const second = fitOneLinkParameters(makeOneLinkData({ noiseNm: 0.08, seed: 4 }));
  assert.deepEqual(first.parameters, second.parameters);
});

test('narrow low-speed excitation exposes weak parameter conditioning', () => {
  const fit = fitOneLinkParameters(makeOneLinkData({ kind: 'limited', noiseNm: 0.03 }));
  assert.ok(fit.condition > 1e3);
});

test('independent noiseless trajectory prediction checks the identified model', () => {
  const fit = fitOneLinkParameters(makeOneLinkData({ noiseNm: 0.02 }));
  const validation = makeOneLinkData({ kind: 'rich', variant: 1, sampleCount: 320, noiseNm: 0, seed: 53 });
  const error = rootMeanSquareError(validation.map((row) => row.torque - predictOneLinkTorque(row, fit.parameters)));
  assert.ok(error < 0.01);
});
