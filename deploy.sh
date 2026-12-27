#!/usr/bin/env bash
set -euo pipefail

echo "==> Real Estate Acquisition OS v4 — Deploy Helper"
if [ ! -f .env ]; then
  echo "ERROR: .env not found. Copy .env.example to .env and configure DATABASE_URL + secrets first."
  exit 1
fi

echo "1/4 Validating environment variables..."
npm run check:env

echo "2/4 Installing dependencies & building frontend..."
npm install --no-audit --no-fund
npm run build

echo "3/4 Applying Supabase/Postgres schema + RLS policies..."
npm run migrate

echo "4/4 Deploying to Vercel (requires Vercel CLI logged in)..."
if command -v vercel >/dev/null 2>&1; then
  vercel --prod
else
  echo "Vercel CLI not installed. Run: npm i -g vercel && vercel --prod"
  echo "Or run locally right now with: npm start"
fi
