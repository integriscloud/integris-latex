#!/bin/sh
# Entry point of a compilation sandbox (one disposable container per job).
# Usage: compile.sh <pdf|xe|lua> <main file path> <seconds> [preview:<-|fr|en>[:<page>,<page>]]
# stdin: tar of the project files (and the cache of the previous run); stdout: tar holding
# "status" (exit code, duration, free space) and the results under "work/". Nothing else is printed:
# the worker reads stdout as data and caps its size.
# Preview mode (gallery of templates, docs/spec.md "Lot Perfectionnement V1"): stdin holds only
# "template.zip"; it is unpacked here, inside the sandbox, and the variant folder ("fr", "en", or
# "-" for the root) is compiled. Two pages (the cover and an inside page: 1 and 2 unless the
# template names others, or the page an assembled template marks with \IntegrisApercu in its .aux)
# are then drawn as "preview-1.jpg" and "preview-2.jpg" next to "status".
set -u
umask 077

engine=$1
main=$2
seconds=$3
mode=${4:-}

# LuaLaTeX runs the Lua guard (sandbox.lua) before the first line of the document.
pretex=
case $engine in
  pdf) flag=-pdf ;;
  xe) flag=-xelatex ;;
  lua) flag=-lualatex pretex="-pretex=\\directlua{dofile('/opt/integris/sandbox.lua')}" ;;
  *) exit 64 ;;
esac
case $seconds in
  '' | *[!0-9]*) exit 64 ;;
esac
# The worker has already checked the path; refuse anything odd again (latexmk has no "--").
case $main in
  '' | /* | -* | *..* | *[!A-Za-z0-9._/\ -]*) exit 64 ;;
esac
pages=1,2
case $mode in
  '' | preview:- | preview:fr | preview:en) ;;
  preview:-:* | preview:fr:* | preview:en:*)
    pages=${mode##*:}
    mode=${mode%:*}
    # One or two page numbers from 1 to 99, nothing else.
    case $pages in
      [1-9] | [1-9][0-9] | [1-9],[1-9] | [1-9],[1-9][0-9] | [1-9][0-9],[1-9] | [1-9][0-9],[1-9][0-9]) ;;
      *) exit 64 ;;
    esac
    ;;
  *) exit 64 ;;
esac

cd /work || exit 70
# Regular files only, owned by the sandbox user; an entry that is not a plain relative file
# makes the run fail (the worker writes the archive, this is a second check).
tar -x -f - --no-same-owner --no-same-permissions --no-overwrite-dir -m 2>/dev/null || exit 71
mkdir -p /tmp/integris || exit 70
# Room for the status taken now: the document may fill /tmp (its font cache is writable) and the
# status, rewritten in place below, must still fit.
printf '%256s' '' >/tmp/integris/status || exit 70

# Directory where TeX runs: the project, or the unpacked variant of a template. unzip drops
# absolute paths and ".." components; the archive can only fill the size-limited /work.
dir=/work
if [ -n "$mode" ]; then
  [ -f /work/template.zip ] || exit 71
  mkdir /work/src || exit 70
  unzip -qq -o /work/template.zip -d /work/src >/dev/null 2>&1
  rm -f /work/template.zip
  # A template is plain files: links of the archive are dropped before anything reads them.
  find /work/src -type l -exec rm -f {} + 2>/dev/null
  # Only a PDF made from the sources may become the preview: shipped PDFs are dropped.
  find /work/src -type f -name "$(basename "$main" .tex).pdf" -exec rm -f {} + 2>/dev/null
  variant=${mode#preview:}
  dir=/work/src
  [ "$variant" = - ] || [ ! -d "/work/src/$variant" ] || dir=/work/src/$variant
  # Room for Ghostscript after TeX (two runs of 10 and 20 s at most).
  seconds=$((seconds > 60 ? seconds - 30 : 30))
fi
cd "$dir" || exit 70
# LuaLaTeX font names database, built with the image (see the Dockerfile).
cp -R /opt/integris/texmf-var /tmp/texmf-var || exit 70

start=$(date +%s%N)
# TERM to the whole process group when the plan's duration is over, KILL 3 s later.
timeout -s TERM -k 3 "$seconds" \
  latexmk -norc -r /opt/integris/latexmkrc "$flag" ${pretex:+"$pretex"} -interaction=nonstopmode \
  -file-line-error -synctex=1 "$main" </dev/null >/dev/null 2>&1
code=$?
end=$(date +%s%N)

# Free space left in the working directory: a full one means the output was too large (TeX then
# fails without a clear message, often with a truncated log).
free=$(df -Pk /work | tail -n 1 | tr -s ' ' | cut -d ' ' -f 4)
printf 'exit=%s\nms=%s\nfree_kb=%s\n' "$code" "$(((end - start) / 1000000))" "$free" >/tmp/integris/status

job=$(basename "$main" .tex)
# First two pages of a template as JPEGs (cover and an inside page), drawn by Ghostscript in
# SAFER mode, reading the PDF only. The size comes from the first page's MediaBox: about 600 px
# wide for a portrait page, 900 px for a landscape one (slides, posters), 1100 px high at most.
if [ -n "$mode" ] && [ -s "$dir/$job.pdf" ]; then
  box=$(timeout -s KILL 10 gs -q -dNODISPLAY -dSAFER --permit-file-read="$dir/" \
    -c "($dir/$job.pdf) (r) file runpdfbegin 1 pdfgetpage /MediaBox pget pop == quit" \
    </dev/null 2>/dev/null)
  res=$(printf '%s\n' "$box" | tr -d '[]' | awk 'NF == 4 && $3 > $1 && $4 > $2 {
    w = $3 - $1; h = $4 - $2; r = (w > h ? 900 : 600) * 72 / w; if (1100 * 72 / h < r) r = 1100 * 72 / h
    if (r < 1) r = 1; if (r > 600) r = 600; printf "%d", r }')
  # Inside page of an assembled template (integris-profil.sty): "\integris@apercu{13}" in the .aux.
  marked=$(sed -n 's/^\\integris@apercu{\([1-9][0-9]\{0,3\}\)}$/\1/p' "$dir/$job.aux" 2>/dev/null | head -n 1)
  [ -n "$marked" ] && pages="${pages%%,*},$marked"
  n=0
  for page in $(printf '%s' "$pages" | tr ',' ' '); do
    [ -n "$res" ] || break
    n=$((n + 1))
    # A page past the end of the document draws nothing (Ghostscript then writes no file).
    timeout -s KILL 10 gs -q -dSAFER -dBATCH -dNOPAUSE -sDEVICE=jpeg -dJPEGQ=85 -r"$res" \
      -dTextAlphaBits=4 -dGraphicsAlphaBits=4 -dFirstPage="$page" -dLastPage="$page" \
      -sOutputFile="/tmp/integris/preview-$n.jpg" "$dir/$job.pdf" </dev/null >/dev/null 2>&1 ||
      rm -f "/tmp/integris/preview-$n.jpg"
  done
fi

# A huge log is cut to its first 2 MB and last 6 MB: the worker reads results in memory.
log=$dir/$job.log
if [ -f "$log" ] && [ "$(wc -c <"$log")" -gt 8388608 ]; then
  # Without room for the copy, the log is dropped rather than kept whole.
  if { head -c 2097152 "$log"; printf '\n\n[...]\n\n'; tail -c 6291456 "$log"; } >/tmp/integris/log 2>/dev/null; then
    cat /tmp/integris/log >"$log"
  else
    : >"$log"
  fi
  rm -f /tmp/integris/log
fi
# Results: the PDF, the log and SyncTeX of the main file, and the intermediate files kept as cache.
# Only regular files are listed, never links; the worker checks every entry again. The main
# file's PDF, log and SyncTeX are taken at the top only (TeX writes them in the current directory):
# a figure named like the job in a subfolder is not a result.
preview=
[ -s /tmp/integris/preview-1.jpg ] && preview=preview-1.jpg
[ -n "$preview" ] && [ -s /tmp/integris/preview-2.jpg ] && preview="$preview preview-2.jpg"
cd "$dir" || exit 70
# Cache files over 5 MB are left out (the cache is an optimisation, never needed).
find . -type f \( -path "./$job.pdf" -o -path "./$job.log" -o -path "./$job.synctex.gz" \
  -o \( -size -5120k \( -name '*.aux' -o -name '*.bbl' -o -name '*.bcf' -o -name '*.blg' \
  -o -name '*.toc' -o -name '*.lof' -o -name '*.lot' -o -name '*.out' -o -name '*.idx' \
  -o -name '*.ind' -o -name '*.ilg' -o -name '*.nav' -o -name '*.snm' -o -name '*.run.xml' \
  -o -name '*.fls' -o -name '*.fdb_latexmk' \) \) \) -print0 2>/dev/null |
  tar -c -f - --format=pax --null --no-recursion \
    -C /tmp/integris status $preview \
    -C "$dir" --transform 's,^\./,work/,' -T - 2>/dev/null
