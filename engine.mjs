// Pure DSP. No DOM, no I/O. Shared by the page, the worker and the tests.
// A time pattern is a list of segments [x0, x1, y0, y1] over one cycle (0..1):
// while output phase runs x0->x1, the read head runs y0->y1 inside the same cycle.
export const TIME_PATTERNS = {
  off: [[0, 1, 0, 1]],
  halftime: [[0, 1, 0, 0.5]],
  halftimeTwice: [[0, 0.5, 0, 0.25], [0.5, 1, 0.5, 0.75]],
  stutter8: Array.from({ length: 8 }, (_, i) => [i / 8, (i + 1) / 8, 0, 1 / 8]),
  stutterEnd16: [[0, 0.75, 0, 0.75], ...Array.from({ length: 4 }, (_, i) => [0.75 + i / 16, 0.75 + (i + 1) / 16, 0.75, 0.75 + 1 / 16])],
  reverse: [[0, 1, 1, 0]],
  reverseEnd: [[0, 0.75, 0, 0.75], [0.75, 1, 1, 0.75]],
  tapeStop: [[0, 0.5, 0, 0.5], ...Array.from({ length: 16 }, (_, i) => {
    const f = (u) => 0.5 + 0.25 * (1 - (1 - u) ** 2);
    return [0.5 + i / 32, 0.5 + (i + 1) / 32, f(i / 16), f((i + 1) / 16)];
  })],
};
export const GATE_PATTERNS = {
  off: null,
  gate8: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
  trance: [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1],
  pump: [0.05, 0.4, 0.8, 1, 0.05, 0.4, 0.8, 1, 0.05, 0.4, 0.8, 1, 0.05, 0.4, 0.8, 1],
};

function read(buf, pos) {
  const n = buf.length;
  const i = Math.floor(pos);
  const f = pos - i;
  const at = (k) => buf[k < 0 ? 0 : k >= n ? n - 1 : k];
  if (f === 0) return at(i);
  const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
  const c1 = 0.5 * (c - a), c2 = a - 2.5 * b + 2 * c - 0.5 * d, c3 = 0.5 * (d - a) + 1.5 * (b - c);
  return ((c3 * f + c2) * f + c1) * f + b;
}

export function render(channels, sampleRate, options = {}) {
  const { bpm = 140, beats = 4, time = 'off', gate = 'off', mix = 1, offsetSec = 0, fadeMs = 5 } = options;
  if (!(bpm >= 40 && bpm <= 300)) throw new RangeError('bpm must be 40-300');
  if (!(mix >= 0 && mix <= 1)) throw new RangeError('mix must be 0-1');
  const pattern = TIME_PATTERNS[time];
  if (!pattern || !(gate in GATE_PATTERNS)) throw new RangeError('unknown pattern');
  const steps = GATE_PATTERNS[gate];
  const reads = pattern.some((q) => q[3] < q[2]);
  const cycle = (60 / bpm) * beats * sampleRate;
  const origin = offsetSec * sampleRate;
  const fade = Math.max(1, (fadeMs / 1000) * sampleRate);
  const head = (seg, phase) => {
    if (seg[0] === seg[2] && seg[1] === seg[3]) return phase;
    return seg[2] + ((phase - seg[0]) * (seg[3] - seg[2])) / (seg[1] - seg[0]);
  };
  const out = channels.map((c) => new Float32Array(c.length));
  const length = channels[0].length;
  let gain = 1;
  const slew = 1 / fade;
  for (let n = 0; n < length; n++) {
    const rel = n - origin;
    const k = Math.floor(rel / cycle);
    const start = origin + k * cycle;
    const phase = (n - start) / cycle;
    // A reversed read in an unfinished last bar would start in silence, so that bar plays straight.
    const segs = reads && start + cycle > length + 1 ? TIME_PATTERNS.off : pattern;
    let i = 0;
    while (i < segs.length - 1 && phase >= segs[i][1]) i++;
    const seg = segs[i];
    // Identity segments read the source index itself, so "off" is bit exact.
    const same = seg[0] === seg[2] && seg[1] === seg[3];
    const pos = same ? n : start + head(seg, phase) * cycle;
    const since = (phase - seg[0]) * cycle;
    let prevPos = pos, w = 1;
    if (since < fade && !(k === 0 && i === 0)) {
      const p = i > 0 ? segs[i - 1] : pattern[pattern.length - 1];
      const pSame = p[0] === p[2] && p[1] === p[3];
      const pStart = i > 0 ? start : start - cycle;
      prevPos = pSame ? n : pStart + head(p, (n - pStart) / cycle) * cycle;
      // The fading-out read may run past either end of the file: hold the edge sample there.
      prevPos = Math.max(0, Math.min(length - 1, prevPos));
      w = 0.5 - 0.5 * Math.cos((Math.PI * since) / fade);
    }
    if (steps) {
      const target = steps[Math.min(15, Math.floor(phase * 16))];
      gain += Math.max(-slew, Math.min(slew, target - gain));
    }
    for (let c = 0; c < channels.length; c++) {
      const dry = channels[c][n];
      let wet = read(channels[c], pos);
      if (w < 1 && prevPos !== pos) wet = wet * w + read(channels[c], prevPos) * (1 - w);
      out[c][n] = mix === 1 ? wet * gain : dry + (wet * gain - dry) * mix;
    }
  }
  return out;
}

export function encodeWav16(channels, sampleRate) {
  const ch = channels.length, n = channels[0].length, bytes = n * ch * 2;
  const v = new DataView(new ArrayBuffer(44 + bytes));
  const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  s(36, 'data'); v.setUint32(40, bytes, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, o += 2) {
    const x = Math.max(-1, Math.min(1, channels[c][i]));
    v.setInt16(o, Math.round(x * 32767), true);
  }
  return v.buffer;
}
