#!/usr/bin/env bash
# Builds the TeX Live image of the sandboxes on this compilation server (docs/spec.md: the full
# distribution, one version a year), from docker/texlive of the kit, then compiles a test
# document in gVisor with the same isolation as the worker (no network, read-only, non-root).
#   sudo /opt/integris/deploy/compile/build-texlive.sh
# About 10 GB to download the first time (base image pinned by digest in the Dockerfile).
set -euo pipefail
. "$(dirname "$0")/../common/lib.sh"
require_root
IMAGE=integris/texlive:2026
[ -f "$KIT_ROOT/docker/texlive/Dockerfile" ] || die "$KIT_ROOT/docker/texlive absent du kit"
bounded 20 docker info --format '{{json .Runtimes}}' | grep -q runsc || die "runtime runsc absent de Docker (harden.sh compile)"

# 59 GB disks: the image takes about 9.2 GB, and its build up to 12 GB more while the base layers
# are downloaded and unpacked; the rest of the server (system, worker image, journal, sandboxes)
# stays under 10 GB.
free_gb=$(df --output=avail -BG /var/lib/docker 2>/dev/null | tail -1 | tr -dc '0-9')
say "Espace libre pour Docker : ${free_gb:-?} Go (il en faut 25)"
[ "${free_gb:-0}" -ge 25 ] || die "moins de 25 Go libres : lancez /opt/integris/deploy/ops/docker-cleanup.sh, puis voir docker system df"

say "Construction de $IMAGE"
# Host network: Docker has no NAT of its own on these servers (harden.sh).
bounded 7200 docker build --network host -t "$IMAGE" "$KIT_ROOT/docker/texlive"

say "Compilation d'essai dans gVisor"
WORK=$(mktemp -d)
trap 'rm -rf -- "${WORK:?}"' EXIT
mkdir -p "$WORK/in"
cat >"$WORK/in/main.tex" <<'TEX'
\documentclass{article}
\begin{document}
Integris LaTeX : compilation d'essai.
\end{document}
TEX
tar -C "$WORK/in" -cf - main.tex |
  timeout -k 5 300 docker run --interactive --rm --runtime=runsc --network=none --read-only --cap-drop=ALL \
    --security-opt=no-new-privileges --user=10001:10001 --cpus=2 --memory=2048m \
    --memory-swap=2048m --pids-limit=128 \
    --tmpfs=/work:rw,nosuid,nodev,size=1024m,mode=0700,uid=10001,gid=10001 \
    --tmpfs=/tmp:rw,nosuid,nodev,size=256m,mode=1777 --log-driver=none --dns=127.0.0.1 \
    --ipc=none "$IMAGE" pdf main.tex 60 >"$WORK/out.tar"
tar -C "$WORK" -xf "$WORK/out.tar"
[ -s "$WORK/work/main.pdf" ] || die "pas de PDF produit (voir $WORK/status)"
say "OK : main.pdf produit dans le bac à sable gVisor ($(cat "$WORK/status" 2>/dev/null | head -n 1))."
