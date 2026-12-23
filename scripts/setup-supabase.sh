#!/usr/bin/env bash
set -eu
IFS= read -rs -p 'Paste the Supabase Session pooler or direct URI with password placeholder intact (hidden): ' uri
echo
IFS= read -rs -p 'Database password (hidden): ' password
echo
printf '%s\n%s' "$uri" "$password" | node scripts/setup-supabase.cjs
