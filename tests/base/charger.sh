#!/bin/bash
# Base d'essai neuve avec toutes les migrations : charger.sh <nom> [dernière migration, ex. 025]. Crée le serveur local au besoin (port 5499).
set -u; ici="$(cd "$(dirname "$0")" && pwd)"; cd "$ici/../../sql" || exit 1; PORT=5499
q() { runuser -u postgres -- psql -X -p $PORT -v ON_ERROR_STOP=1 -q "$@"; }
if ! (cd /tmp && q -d postgres -c 'select 1' >/dev/null 2>&1); then
  V=$(ls /usr/lib/postgresql | sort -n | tail -1) || exit 1
  pg_lsclusters -h | grep -q " gctest " || (cd /tmp && pg_createcluster "$V" gctest -p $PORT >/dev/null) || exit 1
  pg_ctlcluster "$(pg_lsclusters -h | awk '$2 == "gctest" {print $1}')" gctest start || exit 1; sleep 1
fi
case "$1" in gc_*) ;; *) echo "le nom d'une base d'essai commence par gc_"; exit 1;; esac
cd /tmp; q -d postgres -c "drop database if exists $1" 2>/dev/null; q -d postgres -c "create database $1" || exit 1
q -d "$1" < "$ici/socle.sql" || exit 1
for f in "$ici"/../../sql/0*.sql; do n=$(basename "$f"); [[ -n "${2:-}" && "${n:0:3}" > "$2" ]] && break
  out=$(sed -E 's/^create extension if not exists pg_(net|cron).*$//' "$f" | q -d "$1" 2>&1) || { echo "$n : $out" | grep -v NOTICE | head -5; exit 1; }; done
