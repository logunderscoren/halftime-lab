import { render, encodeWav16 } from './engine.mjs';
self.onmessage = ({ data }) => {
  const { id, channels, sampleRate, options } = data;
  try {
    const out = render(channels, sampleRate, options);
    const wav = encodeWav16(out, sampleRate);
    self.postMessage({ id, out, wav }, [wav, ...out.map((c) => c.buffer)]);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
