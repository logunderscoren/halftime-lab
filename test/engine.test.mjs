import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { render, encodeWav16, TIME_PATTERNS, GATE_PATTERNS } from '../engine.mjs';
const SR = 44100;
const sine = (hz, sec, amp = 0.5) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));
const crossings = (b, a, z) => { let c = 0; for (let i = a + 1; i < z; i++) if (b[i - 1] < 0 && b[i] >= 0) c++; return c; };
const maxStep = (b) => { let m = 0; for (let i = 1; i < b.length; i++) m = Math.max(m, Math.abs(b[i] - b[i - 1])); return m; };

test('off is bit exact, at awkward tempos too', () => {
  const x = sine(440, 4);
  for (const bpm of [97.3, 140, 173]) assert.deepEqual(render([x], SR, { bpm })[0], x);
});
test('mix 0 is bit exact', () => {
  const x = sine(440, 2);
  assert.deepEqual(render([x], SR, { time: 'halftime', gate: 'trance', mix: 0 })[0], x);
});
test('halftime halves pitch inside a bar', () => {
  const y = render([sine(400, 4)], SR, { bpm: 120, time: 'halftime' })[0];
  assert.ok(Math.abs(crossings(y, SR * 0.5, SR * 1.5) - 200) <= 1);
});
test('reverse mirrors the bar', () => {
  const x = Float32Array.from({ length: SR * 4 }, (_, i) => i / (SR * 4));
  const y = render([x], SR, { bpm: 120, time: 'reverse' })[0];
  assert.ok(y[SR * 0.5] > y[SR * 1.5]);
  assert.ok(Math.abs(y[SR] - x[SR]) < 1e-3);
});
test('stutter8 repeats its first eighth', () => {
  const x = sine(333, 2), y = render([x], SR, { bpm: 120, time: 'stutter8' })[0], e = SR / 4;
  for (let i = 400; i < e - 400; i += 97) assert.ok(Math.abs(y[i] - y[i + 3 * e]) < 1e-4);
});
test('no clicks, no NaN, no DC jump for every pattern pair', () => {
  const x = sine(110, 4), limit = maxStep(x);
  const dc = new Float32Array(SR * 4).fill(0.5);
  for (const time of Object.keys(TIME_PATTERNS)) {
    assert.ok(render([dc], SR, { bpm: 131, time })[0].slice(4, -4).every((v) => Math.abs(v - 0.5) < 1e-6), `dc ${time}`);
    for (const gate of Object.keys(GATE_PATTERNS)) {
      const y = render([x], SR, { bpm: 131, time, gate })[0];
      assert.ok(y.every(Number.isFinite));
      assert.ok(maxStep(y) < limit + 2 * 1.6 / (0.005 * SR), `click ${time}/${gate} ${maxStep(y)}`);
    }
  }
});
test('stereo stays independent and length never changes', () => {
  const [l, r] = render([sine(200, 1), new Float32Array(SR)], SR, { time: 'tapeStop', gate: 'pump' });
  assert.equal(l.length, SR); assert.ok(r.every((v) => v === 0));
});
test('bad options throw', () => {
  for (const o of [{ bpm: 0 }, { bpm: NaN }, { mix: 2 }, { time: 'nope' }, { gate: 'nope' }]) assert.throws(() => render([new Float32Array(8)], SR, o), RangeError);
});
test('WAV header is accepted by ffprobe', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'htl-')), 'a.wav');
  writeFileSync(f, Buffer.from(encodeWav16([sine(440, 1), sine(220, 1)], SR)));
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', f])).streams[0];
  assert.equal(j.codec_name, 'pcm_s16le'); assert.equal(j.channels, 2); assert.equal(Number(j.duration), 1);
});
test('a 3 minute stereo track renders quickly', () => {
  const x = new Float32Array(SR * 180), t = performance.now();
  render([x, x], SR, { time: 'halftime', gate: 'trance' });
  const ms = performance.now() - t; console.log('render ms', Math.round(ms)); assert.ok(ms < 15000);
});
