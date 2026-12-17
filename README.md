# Komati Venugopal — Portfolio & Admin CMS

Dynamic full-stack portfolio website and Admin CMS powered by Node.js and Express. Supports **local SQLite mode** out of the box and **Vercel + Supabase (Free $0/month)** cloud deployment.

## Local Run (SQLite + `uploads/`)

1. Run `npm install`
2. Run `npm start`
3. Open `http://localhost:3000` (Portfolio) or `http://localhost:3000/admin` (Admin CMS)

## Free Cloud Deployment (Vercel + Supabase)

1. Create a free Supabase project (`https://supabase.com`), open **SQL Editor**, and run `supabase/schema.sql`.
2. Copy `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from Supabase **Project Settings → API**.
3. Push this project to a GitHub repository.
4. Import the repo in Vercel (`https://vercel.com`), add environment variables (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `SESSION_SECRET`, and optional `SMTP_*`), and deploy.
5. Visit `https://your-app.vercel.app/admin` to upload your profile photo/CV or import your JSON backup and publish live.
