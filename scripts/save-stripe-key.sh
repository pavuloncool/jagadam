#!/bin/zsh
# Zapisuje testowy klucz Stripe w .dev.vars i jako sekret Workera. Klucz nie jest wyświetlany.
# Użycie: skopiuj klucz w Stripe (sk_test_...), potem: zsh scripts/save-stripe-key.sh
# Klucz jest czytany ze schowka i schowek jest potem czyszczony.
set -e
cd "$(dirname "$0")/.."
KEY="$(pbpaste | tr -d '[:space:]')"
case "$KEY" in
  sk_test_*|rk_test_*) ;;
  *) echo "W schowku nie ma klucza testowego (sk_test_...). Skopiuj go w Stripe i uruchom ponownie. Nic nie zapisano."; exit 1 ;;
esac
grep -v '^STRIPE_SECRET_KEY=' .dev.vars > .dev.vars.tmp || true
printf 'STRIPE_SECRET_KEY=%s\n' "$KEY" >> .dev.vars.tmp
mv .dev.vars.tmp .dev.vars
echo "Zapisano w .dev.vars"
printf '%s' "$KEY" | npx wrangler secret put STRIPE_SECRET_KEY
unset KEY
printf '' | pbcopy
echo "Gotowe. Schowek wyczyszczony."
