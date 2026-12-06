"""Build practice-speech.wav: espeak-ng speech over a synthesized bowed-string line.

Run: python3 fixtures/audio/make_wav.py   (needs espeak-ng and numpy)
The instrument is additive synthesis (sawtooth-like partials, 5.5 Hz vibrato, bow
noise) playing a scale pattern; it keeps sounding under some utterances at -8 dB and
stops for others, like a player who talks in the pauses. 48 kHz mono, 60 s.
"""
import json, subprocess, tempfile, wave, pathlib
import numpy as np

SR = 48000
DUR = 60.0
here = pathlib.Path(__file__).parent
script = json.loads((here / 'script.json').read_text())
rng = np.random.default_rng(7)

def tone(f0, dur, amp=0.18):
    t = np.arange(int(dur * SR)) / SR
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.5 * t) * np.clip(t / 0.3, 0, 1)
    phase = 2 * np.pi * np.cumsum(f0 * vib) / SR
    sig = sum((0.9 ** k) / k * np.sin(k * phase) for k in range(1, 14))
    env = np.minimum(1, t / 0.06) * np.minimum(1, (dur - t) / 0.08)
    noise = rng.normal(0, 0.02, len(t))
    return amp * env * (sig / 2.2 + noise)

def instrument(total):
    out = np.zeros(int(total * SR))
    scale = [293.66, 329.63, 369.99, 392.0, 440.0, 493.88, 554.37, 587.33]
    pos, i = 0.0, 0
    while pos < total - 0.5:
        f = scale[[0, 2, 4, 7, 5, 3, 1, 6][i % 8]] * (1 if (i // 8) % 2 == 0 else 1.5)
        d = 0.45
        seg = tone(f, d)
        s = int(pos * SR)
        out[s:s + len(seg)] += seg[: len(out) - s]
        pos += d; i += 1
    return out

def speak(text):
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        subprocess.run(['espeak-ng', '-v', 'en-us', '-s', '150', '-a', '170', '-w', f.name, text], check=True)
        with wave.open(f.name) as w:
            sr = w.getframerate()
            x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
    # resample to 48 kHz (linear is fine for a test fixture)
    n = int(len(x) * SR / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x)

mix = instrument(DUR)
for k, u in enumerate(script['utterances']):
    v = speak(u['text']) * 0.8
    s = int(u['t'] * SR)
    e = min(len(mix), s + len(v))
    # odd utterances: player stops (instrument ducked to silence); even: keeps playing underneath at -8 dB
    gain = 0.0 if k % 2 else 0.4
    mix[s - SR // 4:e + SR // 4] *= gain
    mix[s:e] += v[: e - s]
mix = np.clip(mix, -0.99, 0.99)
with wave.open(str(here / 'practice-speech.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
print('wrote practice-speech.wav', len(mix) / SR, 's')
