#!/bin/sh
# Transcribes every RS3 capture that has no up-to-date .txt yet, then rebuilds where all NPCs stand (data/rs3/spawns).
# For who records their own sessions: it reads the recordings in their home folder. They are never in the repository.
# Needs a JDK (javac/java) and RSProx (with its RS3 decoders) installed for this user.
# Usage: sh tools/rsprox/transcribe.sh [captureDir]   (default: ~/.rsprox/binary/RuneScape 3)
set -e
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
home=${USERPROFILE:-$HOME}
dir=${1:-$home/.rsprox/binary/RuneScape 3}
jars="$home/.rsprox/launcher/repository"
sep=":"; case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) sep=";"; jars=$(cygpath -m "$jars"); dir=$(cygpath -m "$dir");; esac
cp=$(ls "$jars"/*.jar | tr '\n' "$sep")
out="$repo/.local/rsprox-tools"; mkdir -p "$out"
javac -proc:none -d "$out" -cp "$cp" "$here/Transcribe.java"
todo=""
for bin in "$dir"/*.bin; do
  [ -e "$bin" ] || continue
  txt="${bin%.bin}.txt"
  if [ ! -e "$txt" ] || [ "$bin" -nt "$txt" ]; then todo="$todo|$bin"; fi
done
if [ -n "$todo" ]; then
  IFS='|'; set -- ${todo#|}; unset IFS
  java -cp "$cp$sep$out" Transcribe "$@" 2>&1 | grep -v -e DEBUG -e "all.log" -e "^\s*at " || true
else
  echo "all captures already transcribed"
fi
cd "$repo" && node tools/build-spawns.ts "$dir"
