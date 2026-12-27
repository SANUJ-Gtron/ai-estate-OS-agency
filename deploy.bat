@echo off
setlocal enabledelayedexpansion
echo ==> Real Estate Acquisition OS v4 — Windows Deploy Helper

if not exist .env (
  echo ERROR: .env not found. Copy .env.example to .env and fill in DATABASE_URL and secrets first.
  exit /b 1
)

echo 1/4 Validating environment variables...
call npm run check:env
if errorlevel 1 exit /b 1

echo 2/4 Installing dependencies and building frontend...
call npm install --no-audit --no-fund
if errorlevel 1 exit /b 1
call npm run build
if errorlevel 1 exit /b 1

echo 3/4 Applying Supabase/Postgres schema and RLS policies...
call npm run migrate
if errorlevel 1 exit /b 1

echo 4/4 Deploying to Vercel (if installed)...
where vercel >nul 2>&1
if %errorlevel%==0 (
  call vercel --prod
) else (
  echo Vercel CLI not found. Install with: npm i -g vercel
  echo Or start locally right now with: npm start
)
