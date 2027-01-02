"""Voix off des vidéos du village : une phrase à la fois (on peut changer de voix d'une phrase à l'autre), puis tout bout à bout.
Usage : python3 scripts/voix-village.py [vidéo…]       Écrit public/voix/<id>.mp3 et src/voix/<id>.json
Chaque phrase : "texte", ou (voix, "texte"), ou (voix, "texte", silence après en secondes).
Le texte lu écrit « Gest Chantier » en deux mots pour la prononciation ; l'affichage le recolle."""
import asyncio, json, os, re, subprocess, sys, wave
import numpy as np, edge_tts

H, F = "fr-FR-RemyMultilingualNeural", "fr-FR-VivienneMultilingualNeural"
PROXY = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
RATE = 24000
VIDEOS = {
    # 1. l'actualité : la première semaine de l'année
    "resolution": dict(rate="+6%", gap=0.22, s=[
        "Ma résolution pour 2027 ?",
        "Arrêter de gérer mes chantiers par SMS.",
        "Maintenant, mon entreprise tient dans un village.",
        "Le planning, le dépôt, l'atelier, l'équipe : chaque bâtiment me dit ce qu'il y a à régler.",
        "Je touche, je règle, c'est fait.",
        "Gest Chantier. Commence l'année gratuitement, le lien est en bio.",
    ]),
    # 2. la curiosité : on dirait un jeu
    "jeu": dict(rate="+6%", gap=0.28, s=[
        (F, "Tu joues encore sur ton téléphone ?"),
        (H, "Non. Je gère mes chantiers."),
        (H, "Cet immeuble, c'est la rénovation de la Villa Martin. Un étage par étape finie."),
        (H, "Là, mon équipe : un casque par personne."),
        (H, "Et ici, deux outils à réparer."),
        (F, "Attends… c'est ton entreprise, ça ?"),
        (H, "Gest Chantier. Le lien est en bio."),
    ]),
    # 3. le plaisir de voir monter
    "maison": dict(rate="+2%", gap=0.3, s=[
        "Regarde bien cet immeuble.",
        "À chaque étape finie sur le chantier, il prend un étage.",
        (H, "Deux.", 0.12), (H, "Trois.", 0.12), (H, "Quatre.", 0.12), (H, "Cinq.", 0.12), (H, "Six.", 0.35),
        "Et le jour où tu livres, il devient une maison dans ta rue.",
        "Ton travail, tu le vois grandir.",
        "Gest Chantier. Le lien est en bio.",
    ]),
    # 4. l'actualité : en janvier, le comptable réclame les tickets
    "ticket": dict(rate="+6%", gap=0.22, s=[
        "Janvier. Ton comptable réclame les tickets de l'année.",
        "Ils sont où ? Au fond du camion ?",
        "Cette année, fais autrement.",
        "Une photo, un type, c'est rangé.",
        "Dans ton village, le ticket de la banque s'allonge à chaque justificatif.",
        "Et d'un geste, le PDF part chez ton comptable.",
        "Gest Chantier. Le lien est en bio.",
    ]),
    # 5. ce que les autres n'ont pas : le lien sans compte
    "lien": dict(rate="+6%", gap=0.22, s=[
        "Ton sous-traitant n'installera jamais ton appli.",
        "Alors envoie-lui juste un lien.",
        "Pas de compte, pas de mot de passe.",
        "Il voit où il va, et quand. Jamais tes prix.",
        "Il envoie ses photos, puis il appuie sur J'ai fini.",
        "Et toi, tu vérifies.",
        "Gest Chantier. Le lien est en bio.",
    ]),
    # La présentation montée serrée (une minute) ; les phrases 12 et 13 laissent la place à une séquence filmée
    "dynamique": dict(rate="+12%", gap=0.17, s=[
        "Ça ressemble à un jeu.",
        "C'est ton entreprise.",
        "Le planning, l'équipe, le dépôt, l'atelier, les sous-traitants, les tickets : tout est là.",
        "Fini les SMS, fini le carnet.",
        "Tu places ton équipe : chacun sait où il va demain.",
        "Sur le chantier, une étape finie, c'est un étage de plus.",
        "Livré ? Il devient une maison dans ta rue.",
        "Le dépôt te dit quoi commander. L'atelier, quoi réparer.",
        "Ton sous-traitant reçoit un simple lien. Pas de compte. Jamais tes prix.",
        "Tes tickets ? Une photo, et le PDF part chez ton comptable.",
        "Chaque matin, tu touches, c'est réglé.",
        "Et plus tu t'en sers, plus ton village s'anime.",
        (H, "Gest Chantier, je le construis à Montpellier, avec les retours des artisans.", 0.25),
        (H, "Et ce n'est qu'un début.", 1.0),
        "Essaie-le gratuitement, et dis-moi ce qui te manque.",
    ]),
    # Le film du chantier (avant, après) : une voix qui pose des questions. Chaque fait vient de ce que le propriétaire dit
    # ou montre dans ses vidéos. Le silence après la phrase 4 laisse parler sa vraie voix ; celui après la 8 prépare la révélation.
    "chantier": dict(rate="+10%", gap=0.2, s=[
        (F, "Regarde bien cette mezzanine.", 0.12),
        (F, "À la fin de la vidéo, elle aura disparu.", 0.35),
        (F, "Une maison en pierre. On monte à l'étage."),
        (F, "Et là : un petit étage en bois, dans la pièce."),
        (F, "Toi, tu l'aurais gardé ?", 2.05),
        (F, "Avant de démonter, une chose est déjà faite : tout le plafond, en placo."),
        (F, "Il ne manque qu'une chose : la fenêtre de toit."),
        (F, "La suite du plan ? Démonter le bois. Puis descendre ce mur.", 0.45),
        (F, "Et maintenant, regarde.", 0.7),
        (F, "La mezzanine ? Disparue.", 0.3),
        (F, "Il ne reste que ses attaches, sur le mur."),
        (F, "Le mur ? Descendu. Les pierres attendent, en tas."),
        (F, "Et la poutre métallique ? Maintenant, on ne voit plus qu'elle.", 0.35),
        (F, "Avant.", 0.8),
        (F, "Après.", 0.9),
        (F, "Alors : la pierre, tu la laisses apparente, ou tu la caches ?"),
        (F, "Dis-le en commentaire."),
        (F, "Il reste la fenêtre de toit : abonne-toi pour la suite."),
    ]),
    # La présentation de deux minutes
    "presentation": dict(rate="-2%", gap=0.5, s=[
        "Un artisan passe ses journées sur les chantiers. Pas derrière un bureau.",
        "Pourtant, il faut tout tenir : le planning, l'équipe, le matériel, les sous-traitants, les tickets.",
        (H, "Alors tout finit dans des SMS, sur un carnet, ou dans la tête.", 0.7),
        (H, "J'ai créé Gest Chantier pour ça.", 0.8),
        "Ici, ton entreprise devient un village. Chaque bâtiment, c'est une partie de ton travail.",
        "Le planning : tu places ton équipe, et chacun sait où il va demain.",
        "Les chantiers : à chaque étape finie, l'immeuble prend un étage. Une fois livré, il devient une maison dans ta rue.",
        "Le dépôt et l'atelier : ce qu'il faut commander, ce qu'il faut réparer.",
        "Tes sous-traitants reçoivent un simple lien, sans compte. Ils voient leurs interventions, jamais tes prix.",
        "La comptabilité : tu prends tes tickets en photo, et un PDF part chez ton comptable.",
        "Tes compagnons, eux, voient leur journée : où aller, quoi faire. Rien de plus.",
        "Et chaque matin, l'appli te dit ce qu'il y a à régler. Tu touches, c'est fait.",
        "Plus tu t'en sers, plus ton village s'anime : des trophées à gagner en équipe, sans classement.",
        (H, "Tout ça, sur le téléphone que tu as déjà.", 0.9),
        "Gest Chantier est fait à Montpellier, par BabTech.",
        "Je le construis pour les artisans, avec leurs retours. Chaque remarque compte, et je m'en sers pour l'améliorer.",
        "Ce que tu vois aujourd'hui n'est qu'un début. Je continue à le développer, mois après mois.",
        "Bientôt : ton village aux couleurs de ton entreprise, le portfolio de tes réalisations, et ton site internet relié à tes chantiers.",
        (H, "Mon engagement est simple : un outil clair, qui te fait gagner du temps, et qui respecte tes données.", 0.8),
        "Essaie-le gratuitement, et dis-moi ce qui te manque.",
        "Gest Chantier. Pilote ton entreprise comme un village.",
    ]),
}
is_word = lambda x: re.search(r"[^\W_]", x) is not None

async def say(voice, text, rate):
    for attempt in range(4):
        try:
            com = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary", proxy=PROXY)
            words, audio = [], bytearray()
            async for ch in com.stream():
                if ch["type"] == "audio": audio += ch["data"]
                elif ch["type"] == "WordBoundary": words.append((ch["text"], ch["offset"] / 1e7, (ch["offset"] + ch["duration"]) / 1e7))
            pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-f", "s16le", "-ac", "1", "-ar", str(RATE), "pipe:1"], input=bytes(audio), capture_output=True, check=True).stdout
            return np.frombuffer(pcm, dtype=np.int16), words
        except Exception as e:
            if attempt == 3: raise
            await asyncio.sleep(1.5)

def shown(text, words, t0):
    """Les mots affichés, chacun avec son instant ; la ponctuation isolée se colle au mot d'avant."""
    toks = text.split()
    out = []
    real = [t for t in toks if is_word(t)]
    if len(real) == len(words): times = [(w[1], w[2]) for w in words]
    else:   # la voix a découpé autrement : on répartit selon la longueur des mots
        a, b = words[0][1], words[-1][2]; total = sum(len(t) for t in real); acc = 0; times = []
        for t in real: times.append((a + (b - a) * acc / total, a + (b - a) * (acc + len(t)) / total)); acc += len(t)
    k = 0
    for t in toks:
        if not is_word(t):
            if out: out[-1]["t"] += "\u00a0" + t
            continue
        s, e = times[k]; k += 1
        if out and out[-1]["t"] == "Gest" and t.startswith("Chantier"): out[-1]["t"] = "Gest" + t; out[-1]["e"] = round(t0 + e, 3); continue
        out.append({"t": t, "s": round(t0 + s, 3), "e": round(t0 + e, 3)})
    return out, len(real) == len(words)

async def one(vid, v):
    items = [(x if isinstance(x, tuple) else (H, x)) for x in v["s"]]
    got = await asyncio.gather(*[say(it[0], it[1], v["rate"]) for it in items])
    t, chunks, sentences, exact = 0.0, [], [], True
    for it, (pcm, words) in zip(items, got):
        # le silence de fin de la synthèse est coupé : le rythme se règle avec `gap`
        end = min(len(pcm), int((words[-1][2] + 0.12) * RATE)); pcm = pcm[:end]
        ws, ok = shown(it[1], words, t); exact &= ok
        sentences.append({"voice": "F" if it[0] == F else "H", "text": it[1].replace("Gest Chantier", "GestChantier"), "s": ws[0]["s"], "e": ws[-1]["e"], "words": ws})
        gap = it[2] if len(it) > 2 else v["gap"]
        chunks += [pcm, np.zeros(int(gap * RATE), dtype=np.int16)]; t += len(pcm) / RATE + gap
    audio = np.concatenate(chunks[:-1])
    wav = f"/tmp/voix-{vid}.wav"
    with wave.open(wav, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(audio.tobytes())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", "-b:a", "160k", f"public/voix/{vid}.mp3"], check=True); os.remove(wav)
    os.makedirs("src/voix", exist_ok=True)
    json.dump({"duration": round(len(audio) / RATE, 3), "sentences": sentences}, open(f"src/voix/{vid}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{vid:13s} {len(audio) / RATE:6.1f} s  {sum(len(s['words']) for s in sentences)} mots{'' if exact else '  (minutage réparti sur une phrase)'}")

async def main():
    want = sys.argv[1:] or list(VIDEOS)
    for vid in want: await one(vid, VIDEOS[vid])
asyncio.run(main())
