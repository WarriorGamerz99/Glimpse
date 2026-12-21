# Glimpse Supabase Backend Deployment

## Quick Summary
1. Create a free Supabase account/project
2. Run the SQL setup script
3. Paste your Supabase URL/anon key into `glimpse/backend.js`
4. Deploy to Netlify/GitHub Pages
5. Test everything works

---

## Step 1: Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and sign up for a free account
2. Create a new project — give it a name and choose a region
3. Wait for the project to provision (takes ~2 minutes)

## Step 2: Run the Database Setup

1. In your new Supabase project dashboard, go to **SQL Editor** → **New Query**
2. Copy and paste the contents of `glimpse/supabase_setup.sql` into the editor
3. Click **Run** to execute all statements

This creates 6 tables (profiles, posts, comments, chats, messages) and 13 RLS policies for:
- Row-level security (users can only modify their own data)
- Media storage access
- Authentication-protected operations

## Step 3: Configure Supabase in the App

1. In your Supabase project, go to **Settings** → **API**
2. Copy the **Project URL** and **anon public key** (NOT the service_role secret key!)
3. Open `glimpse/backend.js` in a text editor
4. Replace the empty strings on lines 6-7:

```javascript
const SUPABASE_URL = 'YOUR_PROJECT_URL_HERE';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY_HERE';
```

5. Save the file

## Step 4: Deploy to a Static Host

### Option A: Netlify (recommended)
1. Push your `glimpse` folder to a GitHub repository
2. Go to [netlify.com/drop](https://netlify.com/drop) or **New site → Deploy from git**
3. Drag and drop the `glimpse` folder, or select your repo
4. Netlify will auto-deploy at a random subdomain

### Option B: GitHub Pages
1. In your GitHub repo, go to **Settings** → **Pages**
2. Set source to `main` branch / `(root)` folder
3. Save — the site deploys at `https://<user>.github.io/<repo>/`

### Option C: Any static host
- Upload the contents of `glimpse/` to any static file host
- The app works with just HTML/JS — no server needed

## Step 5: Test Everything

### Local Mode (no Supabase configured)
- Open the deployed URL in your browser
- All existing features work: feed, posts, comments, DMs, friend system, stories, profiles
- Data stays in localStorage — functional even without internet

### Cloud Mode (with Supabase configured)
1. **Sign up / Log in**: Use the auth dialog (email/password). First-time sign-up creates a profile automatically.
2. **Post photos/videos**: Click the `+` button, select a file under 32MB. With Supabase, media syncs to cloud storage.
3. **DMs & group chats**: Message friends, create group chats — data syncs in real-time across tabs.
4. **Close friends**: Toggle "Close friends only" on posts — only approved users see them.
5. **Explore different tabs**: Feed, Explore, Reels, Chats, Friends, Me — all work with cloud sync.

### Test Real-Device Sync
1. Open the app in two browser tabs (or on two devices on same network)
2. Log in as different accounts in each tab
3. Post from one tab — see it appear in the other within seconds (real-time via Supabase)

---

## Rollback: Use Local Mode Only

If you don't want Supabase:
- Leave `SUPABASE_URL` and `SUPABASE_ANON_KEY` as empty strings in `backend.js`
- The app automatically falls back to localStorage + IndexedDB
- All existing features work exactly as before — no configuration needed

---

## Files in this repo

| File | Purpose |
|------|---------|
| `glimpse/backend.js` | Auth + DB + Media layer with Supabase + local fallback |
| `glimpse/index.html` | Full UI with auth dialog + Supabase CDN |
| `glimpse/supabase_setup.sql` | 6-table schema + 13 RLS policies |
| `glimpse/` | All frontend code (HTML + CSS + JS) |

---

## Security Notes

⚠️ **Never** use your `service_role` secret key in the frontend — it bypasses all RLS policies.
⚠️ Only paste the **anon public key** (starts with `eyJhbGciOiJ...`)
⚠️ The SQL script creates RLS policies that enforce: users can only modify their own data, close friends restrictions, chat member access, etc.
⚠️ Media uploads are limited to 32MB max (configurable in `backend.js` line 162)

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Couldn't reach your data" on load | Check that SUPABASE_URL and SUPABASE_ANON_KEY are correctly pasted (no trailing spaces) |
| Auth won't sign in | Verify the SQL was run in Supabase; check that email/password match a real account |
| Media upload fails | Ensure file is under 32MB; check browser console for errors |
| Real-time not syncing | Open browser devTools → Console — look for Supabase connection errors |
| "That video is too big" | Reduce video size or compress before uploading |
| RLS policy errors | Re-run the SQL script; ensure `create extension "uuid-ossp"` ran first |

---

## Optional: Customize Further

- **Change the 32MB limit**: Edit `backend.js` line 162 (`maxBytes: 32 * 1048576`)
- **Add more tables**: Extend the SQL schema and update `backend.js` db.set/db.remove handlers
- **Change bucket name**: Edit `backend.js` media.upload and media.url to use a different storage bucket ID