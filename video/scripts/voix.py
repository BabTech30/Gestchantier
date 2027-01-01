"""Genere la voix off et le minutage mot a mot de chaque video.
Usage : SSL_CERT_FILE=... python3 scripts/voix.py [voix]
Ecrit public/voix/<id>.mp3 et src/voix/<id>.json"""
import asyncio, json, os, sys
import edge_tts

VOICE = sys.argv[1] if len(sys.argv) > 1 else "fr-FR-RemyMultilingualNeural"
PROXY = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
# Le texte lu ecrit « Gest Chantier » en deux mots pour la prononciation ; l'affichage le recolle.
SCRIPTS = {
    "planning": [
        "Ton planning de la semaine, il est où ?",
        "Sur un carton, dans ta tête, ou dans quinze SMS ?",
        "Avec Gest Chantier, tu places tes gars en deux clics.",
        "Chacun voit sur son téléphone où il va demain, avec l'adresse du chantier.",
        "Fini les appels à six heures du matin.",
        "Teste-le gratuitement. Le lien est en bio.",
    ],
    "journal": [
        "Vous en êtes où sur mon chantier ?",
        "Tu la connais, cette question.",
        "Avec Gest Chantier, ton équipe prend une photo, ajoute une note, et tout est rangé dans le journal du chantier.",
        "Toi, tu vois tout, depuis le bureau ou depuis le camion.",
        "Une trace datée pour chaque étape.",
        "Teste-le gratuitement. Le lien est en bio.",
    ],
    "poche": [
        "Artisan, tu as mieux à faire que de courir après les infos.",
        "Chantiers, planning, tâches, matériel, outillage : tout est dans Gest Chantier.",
        "Le patron pilote, le chef organise, le compagnon sait quoi faire.",
        "Ça marche sur le téléphone que tu as déjà.",
        "Teste-le gratuitement. Le lien est en bio.",
    ],
}

async def one(vid, sentences):
    text = " ".join(sentences)
    com = edge_tts.Communicate(text, VOICE, rate="+8%", boundary="WordBoundary", proxy=PROXY)
    words, audio = [], bytearray()
    async for ch in com.stream():
        if ch["type"] == "audio": audio += ch["data"]
        elif ch["type"] == "WordBoundary":
            words.append({"t": ch["text"], "s": round(ch["offset"] / 1e7, 3), "e": round((ch["offset"] + ch["duration"]) / 1e7, 3)})
    open(f"public/voix/{vid}.mp3", "wb").write(audio)
    os.makedirs("src/voix", exist_ok=True)
    json.dump({"voice": VOICE, "sentences": sentences, "words": words}, open(f"src/voix/{vid}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(vid, len(words), "mots", words[-1]["e"], "s |", " ".join(w["t"] for w in words)[:230])

async def main():
    for vid, s in SCRIPTS.items(): await one(vid, s)
asyncio.run(main())
