// Original four-bar groove at 120 BPM. All voices, including the drums, are synthesized.
export function demo(rate) {
  const size = 8 * rate;
  const left = new Float32Array(size), right = new Float32Array(size);
  const tau = 2 * Math.PI;
  const hz = note => 440 * 2 ** ((note - 69) / 12);
  const { sin, exp } = Math;
  let seed = 7231;
  function noise() {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return seed / 2147483648;
  }

  // Wrap tails back onto the first beat so the loop starts with its ambience intact.
  function voice(step, duration, pan, synth) {
    const start = Math.round(rate * (step * 0.125 + (step % 2 ? 0.012 : 0)));
    const count = Math.round(duration * rate);
    for (let i = 0; i < count; i++) {
      const j = (start + i) % size;
      const env = Math.min(1, i / (rate * 0.001), (count - i) / (rate * 0.014));
      const sample = synth(i / rate) * env;
      left[j] += sample * (1 - pan);
      right[j] += sample * (1 + pan);
    }
  }

  const chords = [
    [38, 57, 60, 64, 65], [34, 53, 57, 62, 65],
    [31, 53, 57, 58, 62], [33, 55, 58, 61, 64]
  ];
  const hooks = [[76, 81, 77], [74, 72, 69], [77, 74, 70], [73, 76, 79]];
  chords.forEach(([root, ...keys], bar) => {
    const at = 16 * bar;
    for (const step of [0, 6, 8, bar % 2 ? 15 : 11]) {
      voice(at + step, 0.36, 0, t =>
        0.72 * exp(-11 * t) * sin(tau * (51 * t + 2.1 * (1 - exp(-70 * t)))) +
        0.17 * exp(-280 * t) * noise());
    }
    for (const step of [4, 12]) {
      voice(at + step, 0.24, 0.06, t =>
        0.38 * noise() * exp(-19 * t) + 0.26 * sin(1180 * t) * exp(-31 * t));
    }
    for (const step of [0, 2, 3, 5, 6, 8, 10, 11, 14, 15]) {
      let previous = 0;
      const level = step % 2 ? 0.046 : 0.09;
      voice(at + step, 0.18, step % 2 ? -0.38 : 0.26, t => {
        const next = noise(), high = next - previous;
        previous = next;
        return high * level * exp(-(step === 10 ? 24 : 79) * t);
      });
    }
    for (const [step, pitch, length] of [[0, 0, 0.56], [6, 12, 0.19], [8, 0, 0.31], [11, 7, 0.42]]) {
      const omega = tau * hz(root + pitch);
      voice(at + step, length, 0, t =>
        0.31 * (1 - exp(-48 * t)) * exp(-2.7 * t) *
        (sin(omega * t) + 0.36 * sin(2 * omega * t) + 0.16 * sin(3 * omega * t)));
    }
    keys.forEach((note, i) => {
      const omega = tau * hz(note);
      for (const step of [0, 7, 12]) {
        voice(at + step, 1.06, (i - 1.5) * 0.22, t =>
          0.103 * exp(-4.7 * t) * sin(omega * t + 1.1 * exp(-9 * t) * sin(2 * omega * t)));
      }
    });
    hooks[bar].forEach((note, i) => {
      const omega = tau * hz(note);
      const pluck = t => exp(-6.8 * t) * (sin(omega * t) + 0.24 * sin(2.004 * omega * t));
      const step = at + [2, 9, 14][i];
      voice(step, 0.76, -0.14, t => 0.16 * pluck(t));
      voice(step + 3, 0.76, 0.58, t => 0.046 * pluck(t));
    });
  });
  for (const channel of [left, right]) {
    // The last halftime bar reads only through 7 s. Taper that cut and the loop seam.
    const fade = Math.round(rate * 0.004);
    for (let i = 0; i < size; i++) {
      const distance = Math.min(i, size - 1 - i, Math.abs(i - 7 * rate));
      channel[i] = 0.94 * Math.tanh(1.45 * channel[i]) * Math.min(1, distance / fade);
    }
  }
  return [left, right];
}
