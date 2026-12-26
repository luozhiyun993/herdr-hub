// The shell scripts behind the tree, search and menu. POSIX sh, so they also work on another machine.

/** args: root, then folders relative to it ("" = the root). Read with parseListing(). */
export const LIST = `
cd -- "$1" 2>/dev/null || exit 3
printf '%s\\0' "$(pwd -P)" "$(git rev-parse --show-toplevel 2>/dev/null)"
shift
names() { for p in * .[!.]* ..?*; do { [ -e "$p" ] || [ -L "$p" ]; } && [ "$p" != .git ] && printf './%s\\0' "$p"; done; }
for d in "$@"; do (
  if ! cd -- "./$d" 2>/dev/null; then printf '!\\0%s\\0' "$d"; exit; fi
  printf '@\\0%s\\0' "$d"
  n=0
  for p in * .[!.]* ..?*; do
    [ -e "$p" ] || [ -L "$p" ] || continue
    [ "$p" = .git ] && continue
    n=$((n+1)); if [ $n -gt 1000 ]; then printf '+\\0\\0'; break; fi
    if [ -d "$p" ]; then k=d; else k=f; fi
    [ -L "$p" ] && k="$k"l
    printf '%s\\0%s\\0' "$k" "$p"
  done
  names | git check-ignore -z --stdin 2>/dev/null | xargs -0 printf 'i\\0%s\\0'
) done
exit 0`;

/** args: root. Every file under it for the search box: Git's list, else a bounded walk. */
export const FILES = `
cd -- "$1" || exit 3
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then git -c core.quotePath=false ls-files -co --exclude-standard -z
else find . -maxdepth 7 \\( -name .git -o -name node_modules -o -name Library -o -name .Trash \\) -prune -o -type f -print0 2>/dev/null; fi | head -c 6000000`;

/** args: file, limit. Prints its size, a NUL, then its first bytes. */
export const HEAD = `[ -f "$1" ] || exit 4; printf '%s\\0' "$(($(wc -c < "$1")))"; head -c "$2" "$1"`;

/** args: file. Its size and time, then its kind. GNU stat first: its -f means something else, and prints. */
export const FACTS = `[ -e "$1" ] || exit 4
stat -L -c '%s %Y' "$1" 2>/dev/null || stat -L -f '%z %m' "$1"; file -b "$1" 2>/dev/null | head -1`;

/** args: from, to. 17: the name is taken. A change of case only is fine: both names are then one entry, with one
 *  inode. Not -ef, which follows links: a link renamed to its target's name would replace the target. */
export const RENAME = `inode() { ls -di -- "$1" | awk '{ print $1; exit }'; }
if { [ -e "$2" ] || [ -L "$2" ]; } && [ "$(inode "$1")" != "$(inode "$2")" ]; then exit 17; fi; mv -- "$1" "$2"`;

/** args: path. */
export const TRASH = `if [ -x /usr/bin/trash ]; then /usr/bin/trash "$1"
elif [ "$(uname)" = Darwin ]; then osascript -e 'on run a' -e 'tell application "Finder" to delete (POSIX file (item 1 of a) as alias)' -e 'end run' "$1" >/dev/null
else gio trash -- "$1"; fi`;
