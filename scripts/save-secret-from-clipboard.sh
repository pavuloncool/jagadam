#!/bin/zsh
# Zapisuje sekret ze schowka jako sekret Workera (bez wyświetlania), potem czyści schowek.
# Użycie: zsh scripts/save-secret-from-clipboard.sh NAZWA_SEKRETU wymagany_prefiks
# Np.:    zsh scripts/save-secret-from-clipboard.sh STRIPE_WEBHOOK_SECRET whsec_
set -e
cd "$(dirname "$0")/.."
NAME="$1"
PREFIX="$2"
if [[ -z "$NAME" || -z "$PREFIX" ]]; then echo "Użycie: $0 NAZWA prefiks"; exit 1; fi
VALUE="$(pbpaste | tr -d '[:space:]')"
if [[ "$VALUE" != ${PREFIX}* ]]; then
  echo "W schowku nie ma wartości zaczynającej się od ${PREFIX}. Nic nie zapisano."
  exit 1
fi
printf '%s' "$VALUE" | npx wrangler secret put "$NAME"
unset VALUE
printf '' | pbcopy
echo "Gotowe. Schowek wyczyszczony."
