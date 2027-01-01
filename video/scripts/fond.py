"""La musique de fond de la présentation : une nappe douce, faite maison (aucun droit à payer).
Usage : python3 scripts/fond.py      Écrit public/sons/fond.mp3 (2 minutes)."""
import os, subprocess, tempfile, wave
import numpy as np

sr = 44100; dur = 124; t = np.arange(int(sr * dur)) / sr; out = np.zeros((len(t), 2))
f = lambda m: 440 * 2 ** ((m - 69) / 12)
accords = [[50, 57, 62, 66, 69], [47, 54, 62, 66, 71], [43, 55, 62, 67, 71], [45, 57, 61, 64, 69]]   # ré, si mineur, sol, la
L = 8.0
for i in range(int(dur / L) + 1):
    a = i * L; env = np.clip((t - a) / 2.5, 0, 1) * np.clip((a + L + 2.5 - t) / 2.5, 0, 1); env = env * env * (3 - 2 * env)
    for j, m in enumerate(accords[i % 4]):
        for det, pan in ((-0.12, 0.3), (0.12, 0.7)):
            ph = 2 * np.pi * f(m) * (1 + det / 100) * t
            w = (np.sin(ph) + 0.25 * np.sin(2 * ph) + 0.08 * np.sin(3 * ph)) * env * (0.55 if j == 0 else 0.3) * (1 + 0.12 * np.sin(2 * np.pi * 0.13 * t + j))
            out[:, 0] += w * (1 - pan); out[:, 1] += w * pan
# quelques notes claires, très légères
notes = [74, 78, 81, 78, 74, 78, 83, 78, 74, 79, 83, 79, 76, 81, 85, 81]
for k in range(int(dur / 2)):
    a = k * 2.0 + 0.02; d = np.clip(t - a, 0, None); e = np.where(t >= a, np.exp(-d * 1.6), 0) * np.clip(d / 0.02, 0, 1)
    out[:, 0] += np.sin(2 * np.pi * f(notes[k % 16]) * t) * e * 0.10; out[:, 1] += np.sin(2 * np.pi * f(notes[k % 16]) * t + 0.3) * e * 0.10
out /= np.abs(out).max(); out *= 0.7
brut = os.path.join(tempfile.mkdtemp(), "fond.wav")
with wave.open(brut, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((out * 32767).astype(np.int16).tobytes())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", brut, "-af", "lowpass=f=3200,loudnorm=I=-24:TP=-3", "-b:a", "128k", "public/sons/fond.mp3"], check=True)
