# Halftime Lab

[Open the processor](https://logunderscoren.github.io/halftime-lab/) · [FL Studio Mobile guide](https://logunderscoren.github.io/halftime-lab/halftime-in-fl-studio-mobile.html)

![Halftime Lab interface](og.png)

Press Play to hear Night Drive, an original four-bar synth loop. Or drop in a file, set the source BPM and choose a time pattern and a gate. Compare Before and After at the same position. Export writes the After mix to a 16-bit PCM WAV with the decoded frame count.

Files stay in the browser. Web Audio decodes up to 60 MB and six minutes at the browser's sample rate. The processor uses the first two channels. Format support depends on your browser. Each cycle is four beats. Reverse leaves an incomplete final bar straight. Filename hints like 120bpm fill the tempo field.

## Run locally

Serve the repository with `python3 -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000/. No install or build step is needed. Run `node --test` with Node 22 and ffprobe on PATH.

The module worker runs the same pure DSP and WAV writer exercised by the tests. The demo synthesizer uses no audio samples.

MIT licensed. The page links to two paid products by the author. Using the processor is free.
