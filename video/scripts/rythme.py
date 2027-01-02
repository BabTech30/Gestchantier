"""La musique de la présentation montée serrée : un rythme fait maison (aucun droit à payer), arrangé sur la voix.
Le rythme entre quand la visite commence (phrase 2), se retire pendant l'engagement (phrases 12 et 13), revient pour l'invitation.
Usage : python3 scripts/rythme.py [chantier]     Lit src/voix/<nom>.json, écrit public/sons/rythme[-<nom>].mp3."""
import json, os, subprocess, sys, tempfile, wave
import numpy as np

NOM = sys.argv[1] if len(sys.argv) > 1 else "dynamique"
# la phrase où le rythme entre, celle où il se retire, celle où il revient
A, B, C = {"dynamique": (2, 12, 14), "chantier": (2, 8, 9)}[NOM]
SORTIE = "public/sons/rythme.mp3" if NOM == "dynamique" else f"public/sons/rythme-{NOM}.mp3"
voix = json.load(open(f"src/voix/{NOM}.json", encoding="utf-8"))
ph = voix["sentences"]
ENTREE, PAUSE, RETOUR, FIN = ph[A]["s"] - 0.12, ph[B]["s"] - 0.2, ph[C]["s"] - 0.25, voix["duration"] + 4.0
SR, BPM = 44100, 112
TEMPS = 60 / BPM
rng = np.random.default_rng(7)
out = np.zeros((int(SR * FIN), 2))
f = lambda m: 440 * 2 ** ((m - 69) / 12)

def pose(son, t, gain=1.0, pan=0.5):
    """Ajoute un son court à l'instant t."""
    a = int(t * SR)
    if a < 0 or a >= len(out): return
    son = son[: len(out) - a]
    out[a:a + len(son), 0] += son * gain * (1 - pan) * 2 ** 0.5
    out[a:a + len(son), 1] += son * gain * pan * 2 ** 0.5

def bruit(duree, chute, bas, haut):
    """Un souffle filtré (caisse claire, charleston)."""
    n = int(SR * duree); s = np.fft.rfft(rng.standard_normal(n)); fr = np.fft.rfftfreq(n, 1 / SR)
    s[(fr < bas) | (fr > haut)] = 0
    return np.fft.irfft(s, n) * np.exp(-np.arange(n) / SR * chute)

t1 = np.arange(int(SR * 0.45)) / SR
PIED = np.sin(2 * np.pi * (48 * t1 + 90 / 32 * (1 - np.exp(-32 * t1)))) * np.exp(-t1 * 8.5)
CLAQUE = bruit(0.22, 26, 900, 6500); CLAQUE /= np.abs(CLAQUE).max()
CHARL = bruit(0.07, 70, 7000, 14000); CHARL /= np.abs(CHARL).max()
def note(m, duree, chute):
    t = np.arange(int(SR * duree)) / SR; p = 2 * np.pi * f(m) * t
    return (np.sin(p) + 0.35 * np.sin(2 * p) + 0.12 * np.sin(3 * p)) * np.exp(-t * chute) * np.clip(t / 0.004, 0, 1)

ACCORDS = [[50, 57, 62, 66, 69], [47, 54, 62, 66, 71], [43, 55, 62, 67, 71], [45, 57, 61, 64, 69]]   # ré, si mineur, sol, la : deux mesures chacun
MOTIF = [0, 2, 3, 2, 4, 2, 3, 1]   # les notes de l'accord, en croches
plein = lambda t: ENTREE - 0.01 <= t < PAUSE or t >= RETOUR - 0.01
k0 = -int(ENTREE / TEMPS)          # le premier temps fort tombe pile sur l'entrée
for k in range(k0, int((FIN - ENTREE) / TEMPS) + 1):
    t = ENTREE + k * TEMPS
    if t > FIN - 2.6: break
    acc = ACCORDS[(k // 8) % 4]; calme = not plein(t)
    for c in (0, 1):   # deux croches par temps
        tc = t + c * TEMPS / 2
        pose(note(acc[MOTIF[(2 * k + c) % 8]] + 12, 0.5, 7), tc, 0.16 * (0.6 if calme else 1), 0.3 if (2 * k + c) % 2 else 0.7)
        if not calme: pose(note(acc[0] - 12, 0.28, 9), tc, 0.30 if c == 0 else 0.20)
    if calme: continue
    pose(PIED, t, 0.62)
    pose(CHARL, t + TEMPS / 2, 0.10, 0.6); pose(CHARL, t, 0.05, 0.4)
    if k % 2: pose(CLAQUE, t, 0.20)
# la nappe, tout du long, un accord toutes les deux mesures
tt = np.arange(len(out)) / SR; L = 8 * TEMPS
for i in range(-1, int(FIN / L) + 2):
    a = ENTREE + i * L; env = np.clip((tt - a) / 1.2, 0, 1) * np.clip((a + L + 1.2 - tt) / 1.2, 0, 1)
    if not env.any(): continue
    for j, m in enumerate(ACCORDS[i % 4]):
        p = 2 * np.pi * f(m) * tt; w = (np.sin(p * 0.9994) + np.sin(p * 1.0006) + 0.2 * np.sin(2 * p)) * env * (0.05 if j else 0.07)
        out[:, 0] += w; out[:, 1] += w
# une montée juste avant l'entrée et avant le retour, un accord tenu pour finir
for t in (ENTREE, RETOUR):
    n = int(SR * 0.9); m = rng.standard_normal(n) * (np.arange(n) / n) ** 3; pose(np.convolve(m, np.ones(6) / 6, "same"), t - 0.9, 0.10)
for m in ACCORDS[0]: pose(note(m + 12, 3.2, 1.4), min(ph[-1]["e"] + 0.5, FIN - 3.3), 0.10)
out *= np.clip((FIN - tt) / 2.0, 0, 1)[:, None]
out /= np.abs(out).max(); out *= 0.8
brut = os.path.join(tempfile.mkdtemp(), "rythme.wav")
with wave.open(brut, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", brut, "-af", "highpass=f=35,lowpass=f=12000,loudnorm=I=-20:TP=-2", "-b:a", "160k", SORTIE], check=True)
# un extrait court, plein rythme, pour les vidéos de chantier : il part sur un temps fort, un plan peut changer tous les TEMPS
d0 = ENTREE + 32 * TEMPS
if NOM == "dynamique": subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{d0:.4f}", "-t", "14", "-i", "public/sons/rythme.mp3", "-af", "afade=t=out:st=12.2:d=1.8", "-b:a", "160k", "public/sons/rythme-court.mp3"], check=True)
print(f"{SORTIE} : {FIN:.1f} s, le rythme entre à {ENTREE:.2f} s, se retire à {PAUSE:.2f} s, revient à {RETOUR:.2f} s")
