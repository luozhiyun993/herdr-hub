#!/bin/sh
# download.sh <machine> <remote path> <"bytes mtime"> <job folder> <folder to save in>
# Runs on its own, so a download outlives the panel. It ends when its job folder is removed.
# In the job folder: lock (held while this runs), run (its pid), begin, part (what has arrived),
# then saved (where the file went) or error (a reason download.js explains).
on=$1 path=$2 version=$3 job=$4 folder=$5
total=${version%% *}
chunk=1000000 # hc exec cuts one output at 8 MB
misses=0 copy=

bytes() { stat -L -c %s "$1" 2>/dev/null || stat -L -f %z "$1"; } # GNU first: its -f means something else
stop() { printf '%s' "$1" > "$job/error"; exit 1; }
mine() { [ "$(cat "$job/run" 2>/dev/null)" = $$ ]; } # not cancelled, and not started again since
remote() { hc exec --timeout 600 --on "$on" "$@" 2>/dev/null 9>&-; } # children must not keep the lock

# After a failed step: gives up when the file changed or nothing worked for a while.
missed() {
  mine || exit 0
  now=$(exec 9>&-; remote sh -c 'stat -L -c "%s %Y" "$1" 2>/dev/null || stat -L -f "%z %m" "$1"' version "$path")
  [ -z "$now" ] || [ "$now" = "$version" ] || stop changed
  misses=$((misses + 1))
  [ "$misses" -lt 20 ] || stop lost
  sleep 5 9>&-
  mine || exit 0
}

exec 9>> "$job/lock"
perl -e 'open(F, ">&=9") or exit 1; for (1 .. 40) { flock(F, 6) and exit 0; select(undef, undef, undef, 0.05) } exit 1' || exit 0
[ ! -e "$job/saved" ] || rm -f "$job/saved" "$job/part"
rm -f "$job/error"
: >> "$job/part"
got=$(bytes "$job/part")
printf '%s %s' "$(date +%s)" "$got" > "$job/begin"
echo $$ > "$job/run"

while [ "$got" -lt "$total" ]; do
  # Always continue from a whole number of chunks.
  n=$((got / chunk)) want=$((total - got / chunk * chunk))
  [ "$want" -le "$chunk" ] || want=$chunk
  rm -f "$job/chunk" # a read left over from a killed run may still write to the old one
  if remote dd if="$path" bs="$chunk" skip="$n" count=1 status=none > "$job/chunk" && [ "$(bytes "$job/chunk")" = "$want" ]; then
    mine || exit 0
    [ "$got" = $((n * chunk)) ] || dd if=/dev/null of="$job/part" bs="$chunk" seek="$n" 2>/dev/null
    cat "$job/chunk" >> "$job/part" || stop full
    misses=0
  else
    missed
  fi
  got=$(bytes "$job/part")
done
rm -f "$job/chunk"

# The source may have changed on the way, even without a new size or time.
here=$(shasum -a 256 < "$job/part")
while :; do
  there=$(exec 9>&-; remote sh -c '{ sha256sum < "$1" || shasum -a 256 < "$1" || echo none; } 2>/dev/null' sum "$path")
  [ -z "$there" ] || break
  missed
done
if [ "$there" != none ] && [ "${there%% *}" != "${here%% *}" ]; then
  rm -f "$job/part"
  stop changed
fi
mine || exit 0

# Never replaces a file: name.ext, then name (1).ext and so on. ln fails when the name was just taken.
trap 'rm -f "$copy"' EXIT
trap 'exit 1' HUP INT TERM
name=${path##*/} base=${path##*/} ext= i=0
case $name in ?*.*) base=${name%.*} ext=.${name##*.} ;; esac
mkdir -p "$folder" 2>/dev/null
while [ "$i" -lt 1000 ]; do
  dest=$folder/$name
  if [ ! -e "$dest" ] && [ ! -L "$dest" ]; then
    placed=
    if ln "$job/part" "$dest" 2>/dev/null; then
      placed=1
    elif [ ! -e "$dest" ]; then # another disk: copy there first, then rename
      copy=$folder/.herdr-download-$$
      why=$(cp "$job/part" "$copy" 2>&1) || stop "save ${why##*: }"
      mine || exit 0
      mv -n "$copy" "$dest" 2>/dev/null
      [ -e "$copy" ] || placed=1
    fi
    if [ -n "$placed" ]; then
      printf '%s' "$dest" > "$job/saved.new" && mv "$job/saved.new" "$job/saved" || stop full
      rm -f "$job/part"
      exit 0
    fi
  fi
  i=$((i + 1)) name="$base ($i)$ext"
done
stop "save $name"
