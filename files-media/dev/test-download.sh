#!/bin/bash
# Tests mods/files-media/download.sh against a stand-in for `hc exec` that runs here.
# GNU=<folder with GNU stat, dd and sha256sum> also tests against Linux tools.
script=$(cd "$(dirname "$0")/.." && pwd)/mods/files-media/download.sh
t=$(mktemp -d) && cd "$t" || exit 1
trap 'rm -rf "$t"' EXIT
mkdir bin src out jobs

cat > bin/hc <<'H'
#!/bin/bash
# What it does wrong is in $FAIL, once per run unless noted.
while [ "$1" != dd ] && [ "$1" != sh ]; do shift; done
[ -z "$GNU" ] || PATH=$GNU:$PATH
once() { [ ! -e "$MARK" ] && : > "$MARK"; }
file=${2#if=}
if [ "$1" = dd ]; then
  echo x >> "$MARK.dd"
  case $FAIL in
    short) once && { "$@" | head -c 1234; exit 0; } ;;
    code) once && { head -c 1000000 /dev/zero; exit 1; } ;;
    touch) once && touch -t 202001010000 "$file" ;;
    same) once && { "$@"; m=$(stat -f %Sm -t %Y%m%d%H%M.%S "$file"); printf CHANGED | command dd of="$file" conv=notrunc 2>/dev/null; touch -t "$m" "$file"; exit 0; } ;;
    slow) sleep 1 ;; # every time
  esac
elif [ "$FAIL" = nosum ]; then once && exit 1
fi
exec "$@"
H
cat > bin/ln <<'H'
#!/bin/bash
# taken: another program takes the name just before. disk: Downloads is on another disk.
[ "$FAIL" = taken ] && [ ! -e "$MARK" ] && { : > "$MARK"; printf '%*s' "$(/usr/bin/stat -f %z "$1")" "" > "$2"; }
[ "$FAIL" != disk ] || exit 1
exec /bin/ln "$@"
H
cat > bin/sleep <<'H'
#!/bin/bash
[ "$1" != 5 ] || set -- 0.2
exec /bin/sleep "$@"
H
chmod +x bin/*

run() { # name source [out]: runs a download
  mkdir -p "jobs/$1"
  MARK=$t/$1.mark PATH=$t/bin:$PATH sh "$script" fake "$t/$2" "${VERSION:-$(/usr/bin/stat -f '%z %m' "$t/$2")}" "$t/jobs/$1" "${3:-$t/out/$1}"
}
ok() { if [ "$2" = 0 ]; then echo "ok    $1"; else echo "FAIL  $1"; : > failed; fi; }
same() { cmp -s "$t/$2" "$(cat "jobs/$1/saved")" && [ ! -e "jobs/$1/part" ]; }
random() { head -c "$1" /dev/urandom > "src/$2"; }

names() { local f="a'b \$x -影片.tar.gz"; random 2500000 "$f"; run names "src/$f"; run names2 "src/$f" "$t/out/names"
  same names "src/$f" && same names2 "src/$f" && [ -e "out/names/a'b \$x -影片.tar (1).gz" ]; ok "odd names, and a second copy gets (1)" $?; }
empty() { : > src/.env; run empty src/.env; same empty src/.env; ok "empty file" $?; }
short() { random 2000000 short; FAIL=short run short src/short; same short src/short; ok "a cut chunk is read again" $?; }
code() { random 2000000 code; FAIL=code run code src/code; same code src/code; ok "a failed chunk of the right size is read again" $?; }
touched() { random 2500000 touched; FAIL=touch run touched src/touched; [ ! -e jobs/touched/saved ] || same touched src/touched; ok "never saves old bytes when only the time changes" $?; }
changed() { random 2500000 changed; FAIL=same run changed src/changed; [ "$(cat jobs/changed/error)" = changed ] && [ ! -e jobs/changed/saved ] && [ ! -e out/changed ]; local a=$?
  run changed src/changed; [ $a = 0 ] && same changed src/changed; ok "same size and time but other bytes: stops, then starts over" $?; }
nosum() { random 1500000 nosum; FAIL=nosum run nosum src/nosum; same nosum src/nosum; ok "the check waits for a lost connection" $?; }
resume() { random 5000000 resume; mkdir -p jobs/resume; head -c 3300000 src/resume > jobs/resume/part; run resume src/resume; same resume src/resume && [ "$(wc -l < resume.mark.dd)" -eq 2 ]; ok "continues from a whole chunk" $?; }
cancel() { random 5000000 cancel; FAIL=slow run cancel src/cancel & sleep 1.5; rm -rf jobs/cancel; wait $!; [ ! -e jobs/cancel ] && [ ! -e out/cancel ]; ok "cancel" $?; }
again() { random 3000000 again; FAIL=slow run again src/again & sleep 1.5; rm -rf jobs/again; FAIL=slow run again src/again; wait; same again src/again && [ "$(ls out/again | wc -l)" -eq 1 ]; ok "cancel, then again while the first still reads" $?; }
twice() { random 3000000 twice; for i in 1 2 3; do FAIL=slow run twice src/twice & done; wait; same twice src/twice && [ "$(ls out/twice | wc -l)" -eq 1 ] && [ "$(wc -l < twice.mark.dd)" -eq 3 ]; ok "started three times, runs once" $?; }
killed() { random 4000000 killed; FAIL=slow run killed src/killed & sleep 1.5; kill -9 "$(cat jobs/killed/run)"; wait $! 2>/dev/null; run killed src/killed; same killed src/killed; ok "continues after it was killed" $?; }
taken() { random 1000 taken; FAIL=taken run taken src/taken; same taken src/taken && [ "$(ls out/taken | wc -l)" -eq 2 ]; ok "the name is taken at the last moment" $?; }
disk() { random 1000 disk; FAIL=disk run disk src/disk; same disk src/disk && [ "$(ls -A out/disk | wc -l)" -eq 1 ]; ok "Downloads on another disk" $?; }
denied() { random 1000 denied; run denied src/denied /System/nope; case $(cat jobs/denied/error) in save*) ;; *) false ;; esac && [ -e jobs/denied/part ]; ok "Downloads can't be written" $?; }

for each in ${ONLY:-names empty short code touched changed nosum resume cancel again twice killed taken disk denied}; do ( $each ) & done 2>/dev/null
wait 2>/dev/null
[ ! -e failed ]
