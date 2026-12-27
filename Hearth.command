#!/bin/bash
# Hearth: install, run, reset the password or uninstall, on an Apple-silicon Mac.
#
# Double-click this file in Finder. A small Hearth window opens with three green buttons:
# Install, Run and Uninstall. (The first time, macOS may ask you to allow it; see START-HERE.md.)
#
# From a Terminal the same steps are:  ./Hearth.command install | run | orb | password | status | uninstall
#
# The internet is used only by Install, after you agree: a private copy of Python if this Mac
# has none new enough, Python packages, and the local models. Running Hearth is fully offline on
# 127.0.0.1. Nothing needs admin rights, Homebrew, git or gh. Written for macOS's /bin/bash 3.2.
set -Eeuo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
VENV="$ROOT/.venv-ai"
PYTHON="$VENV/bin/python"
DATA="$ROOT/runtime/testbed"
BRAVE_APP="/Applications/Brave Browser.app"
APP_URL="http://127.0.0.1:4173"
UV_DIR="$HOME/.local/bin"
MIN_PASSWORD=8
GUI=0
export PATH="$UV_DIR:/opt/homebrew/bin:/usr/local/bin:$PATH"

# ---------------------------------------------------------------- talking to the person
# In the window (--gui), questions are macOS dialogs and progress lines start with "STEP:".
say() { printf '%s\n' "$*"; }
step() { printf 'STEP: %s\n' "$*"; }
osa_text() { printf '%s' "$1" | /usr/bin/sed 's/\\/\\\\/g; s/"/\\"/g'; }
dialog() { # dialog "message" "OK label" [caution] -> 0 if OK pressed
  local icon="note"; [ "${3:-}" = caution ] && icon="caution"
  /usr/bin/osascript -e "display dialog \"$(osa_text "$1")\" with title \"Hearth\" buttons {\"Cancel\", \"$(osa_text "$2")\"} default button \"$(osa_text "$2")\" cancel button \"Cancel\" with icon $icon" >/dev/null 2>&1
}
notice() {
  if [ "$GUI" = 1 ]; then /usr/bin/osascript -e "display dialog \"$(osa_text "$1")\" with title \"Hearth\" buttons {\"OK\"} default button \"OK\"" >/dev/null 2>&1 || true
  else say "$1"; fi
}
confirm() { # confirm "message" "OK label"
  if [ "$GUI" = 1 ]; then dialog "$1" "$2" "${3:-}"; return; fi
  local a; printf '%s [y/N] ' "$1"; IFS= read -r a || a=""
  case "$a" in y|Y|yes|YES|Yes) return 0;; *) return 1;; esac
}
secret() { # secret "prompt" -> prints the answer; non-zero if cancelled
  if [ "$GUI" = 1 ]; then
    /usr/bin/osascript -e "text returned of (display dialog \"$(osa_text "$1")\" with title \"Hearth\" default answer \"\" with hidden answer buttons {\"Cancel\", \"OK\"} default button \"OK\" cancel button \"Cancel\")" 2>/dev/null
  else
    local s; printf '%s ' "$1" >&2; IFS= read -r -s s || return 1; printf '\n' >&2; printf '%s' "$s"
  fi
}
die() {
  printf '\nSTOPPED: %s\n' "$*" >&2
  [ "$GUI" = 1 ] && notice "$*"
  exit 1
}

# ---------------------------------------------------------------- facts
http_ok() { /usr/bin/curl --silent --fail --max-time 2 --noproxy '*' "$1" >/dev/null 2>&1; }
# HEARTH_SETUP_TEST=1 lets the automated tests exercise these steps on Linux.
is_mac_arm() { [ "${HEARTH_SETUP_TEST:-}" = 1 ] || { [ "$(uname -s)" = "Darwin" ] && [ "$(uname -m)" = "arm64" ]; }; }
need_mac() { is_mac_arm || die "Hearth needs a Mac with Apple silicon (M1 or newer)."; }
py_ok() { "$1" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' >/dev/null 2>&1; }
find_python() {
  local c p
  for c in python3.13 python3.12 python3.11 /opt/homebrew/bin/python3.13 /opt/homebrew/bin/python3.12 \
           /opt/homebrew/bin/python3.11 /usr/local/bin/python3.12 /usr/local/bin/python3.11; do
    p="$(command -v "$c" 2>/dev/null || true)"
    if [ -n "$p" ] && py_ok "$p"; then printf '%s\n' "$p"; return 0; fi
  done
  if command -v uv >/dev/null 2>&1; then
    p="$(uv python find '>=3.11' 2>/dev/null || true)"
    if [ -n "$p" ] && py_ok "$p"; then printf '%s\n' "$p"; return 0; fi
  fi
  return 1
}
installed() { [ -x "$PYTHON" ] && py_ok "$PYTHON" && "$PYTHON" -c 'import fastapi, uvicorn, argon2, mlx_lm' >/dev/null 2>&1; }
has_password() { [ -s "$DATA/auth.json" ]; }
# "running" means the Hearth from THIS folder answers. Another copy (an older download, a second folder)
# can hold the same port; that one is "other_running", so Run, Stop and Uninstall never mix them up.
hearth_answers() { http_ok "$APP_URL/healthz"; }
running_here() {
  local pid
  pid="$(/usr/sbin/lsof -nP -iTCP:4173 -sTCP:LISTEN -t 2>/dev/null | head -1)"
  [ -n "$pid" ] && /bin/ps -o command= -p "$pid" 2>/dev/null | grep -qF "$ROOT/run_dev.py"
}
running() { hearth_answers && running_here; }
other_running() { hearth_answers && ! running_here; }

# ---------------------------------------------------------------- python and brave
ensure_python() {
  local p
  if p="$(find_python)"; then PY311="$p"; return 0; fi
  # macOS's own python3 is 3.9 (or a stub that asks for developer tools); Hearth needs 3.11+.
  # uv installs a private Python into your home folder: no admin password, no Xcode tools.
  if ! command -v uv >/dev/null 2>&1; then
    step "Getting a private copy of Python (one time)…"
    /usr/bin/curl -LsSf https://astral.sh/uv/install.sh | env UV_NO_MODIFY_PATH=1 UV_INSTALL_DIR="$UV_DIR" /bin/sh \
      || die "Could not download Python's installer. Check the internet connection and press Install again."
  fi
  uv python install 3.12 || die "Could not install Python 3.12. Check the internet connection and press Install again."
  p="$(find_python)" || die "Python 3.12 was installed but could not be found."
  PY311="$p"
}

ensure_brave() {
  [ -d "$BRAVE_APP" ] && return 0
  if confirm "Hearth opens in the Brave browser, which is not on this Mac yet. Open Brave's download page now? When Brave is installed, press Run." "Open download page"; then
    /usr/bin/open "https://brave.com/download/"
  fi
}

# ---------------------------------------------------------------- password
set_password() {
  local first second
  [ -x "$PYTHON" ] && "$PYTHON" -c 'import argon2' >/dev/null 2>&1 || die "Please press Install first."
  while :; do
    first="$(secret "Choose a password for Hearth (at least $MIN_PASSWORD characters). You will type it to open what Hearth remembers.")" || return 1
    if [ "${#first}" -lt "$MIN_PASSWORD" ]; then notice "That password is too short. Please use at least $MIN_PASSWORD characters."; continue; fi
    second="$(secret "Type the same password again.")" || return 1
    [ "$first" = "$second" ] && break
    notice "Those two passwords were different. Please try again."
  done
  /bin/mkdir -p "$DATA"; /bin/chmod 700 "$DATA"
  # printf is a shell builtin: the password is never on a command line, and only a hash is stored.
  printf '%s\n' "$first" | "$PYTHON" "$ROOT/tools/set_password.py" --data-dir "$DATA" --force >/dev/null
  first=""; second=""
  step "Password saved."
  return 0
}

# ---------------------------------------------------------------- actions
do_install() {
  need_mac
  local ram
  ram=$(( $(sysctl -n hw.memsize) / 1073741824 ))
  confirm "Install Hearth on this Mac?

This downloads about 7 to 17 GB (Python, Hearth's parts, and the voice and language models sized for this Mac's ${ram} GB of memory). It can take a while on a slow connection.

After this, Hearth runs without the internet and nothing you say leaves this Mac." "Install" || { step "Install cancelled. Nothing was changed."; return 0; }
  ensure_python
  if [ -d "$VENV" ] && ! py_ok "$PYTHON"; then rm -rf "$VENV"; fi
  if [ ! -d "$VENV" ]; then step "Preparing Hearth's own Python…"; "$PY311" -m venv "$VENV"; fi
  # The model scripts call "python3"; use Hearth's own environment, never macOS's stub.
  export PATH="$VENV/bin:$PATH"
  step "Downloading Hearth's parts and models. This is the long part…"
  /bin/bash "$ROOT/scripts/install_models.sh"
  step "Adding the voice…"
  /bin/bash "$ROOT/scripts/install_voice.sh"
  if ! has_password; then set_password || step "No password yet. You will be asked when you press Run."; fi
  ensure_brave
  step "Hearth is installed. Press Run to start it."
  [ "$GUI" = 1 ] || say "Done. Run it with: ./Hearth.command run"
}

do_run() {
  need_mac
  installed || die "Hearth is not installed yet. Please press Install first."
  [ -d "$BRAVE_APP" ] || { ensure_brave; die "Hearth needs the Brave browser. Install Brave, then press Run again."; }
  other_running && die "Another copy of Hearth is already open, from a different folder. Close that one first (press Stop in its window, or restart the Mac), then press Run again."
  if ! has_password; then set_password || die "Hearth needs a password before it can start."; fi
  step "Starting Hearth. The first start can take a minute…"
  exec /bin/bash "$ROOT/scripts/launch_testbed.sh"
}

# The same Hearth, shown as a small orb that floats over the desktop. It has a window of its own, so Brave is not needed.
do_orb() {
  need_mac
  installed || die "Hearth is not installed yet. Please press Install first."
  other_running && die "Another copy of Hearth is already open, from a different folder. Close that one first (press Stop in its window, or restart the Mac), then try again."
  running && die "Hearth is already open in Brave. Press Stop first, then open the orb."
  if ! /bin/bash "$ROOT/scripts/build_orb.sh" --can; then
    if confirm "The floating orb is put together on this Mac, which needs Apple's free Command Line Tools. Apple's own installer will open and download them. When it finishes, press Float on my desktop again." "Get Apple's tools"; then
      /usr/bin/xcode-select --install >/dev/null 2>&1 || true
      step "Waiting for Apple's tools. When they are installed, press Float on my desktop again."
    else step "Cancelled. Nothing was changed."; fi
    return 0
  fi
  if ! has_password; then set_password || die "Hearth needs a password before it can start."; fi
  step "Starting Hearth. The first start can take a minute…"
  HEARTH_FRONT=orb exec /bin/bash "$ROOT/scripts/launch_testbed.sh"
}

do_password() {
  need_mac
  confirm "Choose a new Hearth password? Everything Hearth remembers is kept; only the password changes." "Choose new password" || return 0
  set_password || return 0
  if running; then notice "New password saved. Stop Hearth and press Run again for it to take effect."
  else notice "New password saved."; fi
}

do_status() {
  if is_mac_arm; then say "Mac: Apple silicon"; else say "Mac: not an Apple-silicon Mac"; fi
  if installed; then say "Installed: yes (model size: $(cat "$ROOT/.hearth-profile" 2>/dev/null || echo '?'))"; else say "Installed: no"; fi
  if has_password; then say "Password: set"; else say "Password: not set"; fi
  if [ -d "$BRAVE_APP" ]; then say "Brave: installed"; else say "Brave: missing"; fi
  if running; then say "Running: yes, at $APP_URL"
  elif other_running; then say "Running: no (another copy of Hearth is using $APP_URL)"
  else say "Running: no"; fi
}

# Hugging Face cache folders for exactly the models Hearth uses (never the whole cache).
model_dirs() {
  local hub="${HF_HUB_CACHE:-${HF_HOME:-$HOME/.cache/huggingface}/hub}" py
  py="$PYTHON"; [ -x "$py" ] || py="$(find_python || true)"
  [ -n "$py" ] && [ -x "$py" ] || return 0
  "$py" - "$ROOT/config/models.json" "$hub" <<'PY'
import json, os, sys
config, hub = json.load(open(sys.argv[1])), sys.argv[2]
ids = [p["mlx"] for p in config["profiles"].values()] + [config["stt"]["mlx"], config["tts"]["mlx"]]
for repo in ids:
    path = os.path.join(hub, "models--" + repo.replace("/", "--"))
    if os.path.isdir(path):
        print(path)
PY
}

do_uninstall() {
  local targets=() line answer listing="" size
  running && die "Hearth is running. Press Stop first, then Uninstall."
  [ -d "$VENV" ] && targets+=("$VENV")
  [ -d "$ROOT/.venv" ] && targets+=("$ROOT/.venv")
  [ -d "$ROOT/runtime" ] && targets+=("$ROOT/runtime")
  while IFS= read -r line; do [ -n "$line" ] && targets+=("$line"); done < <(model_dirs)
  if [ "${#targets[@]}" -eq 0 ]; then notice "Hearth is not installed in this folder, so there is nothing to remove."; return 0; fi
  for line in "${targets[@]}"; do
    size="$(/usr/bin/du -sh "$line" 2>/dev/null | cut -f1 | tr -d ' ')"
    listing="$listing
• ${line/#$HOME/~} ($size)"
  done
  local message="Uninstall Hearth?

This permanently deletes everything Hearth remembers (memories, notes, settings and the password), its downloaded models and its Python parts:
$listing

The Brave browser, the private Python copy and this folder stay. To remove the folder too, drag it to the Trash afterwards."
  if [ "$GUI" = 1 ]; then
    dialog "$message" "Delete everything" caution || { step "Uninstall cancelled. Nothing was deleted."; return 0; }
  else
    say "$message"; printf 'Type UNINSTALL to delete these: '; IFS= read -r answer || answer=""
    [ "$answer" = "UNINSTALL" ] || { say "Cancelled. Nothing was deleted."; return 0; }
  fi
  step "Removing Hearth…"
  for line in "${targets[@]}"; do rm -rf "$line"; done
  step "Hearth was removed from this Mac."
  [ "$GUI" = 1 ] && notice "Hearth was removed. On an SSD, deleted files are protected by FileVault rather than overwritten."
  return 0
}

open_window() {
  need_mac
  say "Opening the Hearth window. You can leave this Terminal window alone; closing the Hearth window also stops Hearth."
  exec /usr/bin/osascript -l JavaScript "$ROOT/installer/gui/hearth-window.js" "$ROOT"
}

ACTION="${1:-window}"
[ "${2:-}" = "--gui" ] && GUI=1
case "$ACTION" in
  window) if is_mac_arm; then open_window; else do_status; die "Hearth needs a Mac with Apple silicon (M1 or newer)."; fi ;;
  install) do_install ;;
  run|launch) do_run ;;
  orb|float) do_orb ;;
  password) do_password ;;
  status) do_status ;;
  uninstall) do_uninstall ;;
  -h|--help|help) /usr/bin/sed -n '2,11p' "$0" | /usr/bin/sed 's/^# \{0,1\}//' ;;
  *) die "Unknown step '$ACTION'. Use install, run, orb, password, status or uninstall." ;;
esac
