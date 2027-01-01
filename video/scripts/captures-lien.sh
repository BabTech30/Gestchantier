#!/bin/bash
# Prépare une base d'essai et la vraie fonction serveur, puis photographie la page de l'intervenant.
set -e; cd "$(dirname "$0")/../.."; DB=gc_video; export BASE=8796
bash tests/base/charger.sh $DB; python3 tests/lien/semer.py $DB
DB=$DB node tests/lien/serveur.mjs > /tmp/captures-lien.log 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT; for i in $(seq 40); do grep -q . /tmp/captures-lien.log && break; sleep 0.25; done
node video/scripts/captures-lien.js
