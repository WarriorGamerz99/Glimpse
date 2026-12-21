# Glimpse - Instagram-style Social App with Supabase

## Quick Start (Local Fallback Mode)
1. Unzip and keep both `index.html` and `backend.js` together
2. Open `index.html` in a browser — the app works immediately with localStorage fallback
3. No server needed for basic use

## Plugging in Supabase (Cloud Sync)
Follow these steps to connect your app to Supabase for cloud authentication, database, and media storage.

### Step 1: Create a Supabase Account and Project
1. Go to [supabase.com](https://supabase.com) and sign up for a free account
2. Click **"New Project"**
3. Choose a project name, region, and password
4. Wait for the provisioning to complete (takes ~2 minutes)

### Step 2: Run the Database Schema
1. In your Supabase dashboard, go to the **SQL Editor** 
2. Copy and paste the contents of `schema.sql` (provided below)
3. Click **Run** to execute
4. You should see all 5 tables created successfully

### Step 3: Configure Supabase in the App
1. In your Supabase dashboard, go to **Settings → API**
2. Copy your **Project URL** and **anon public key** (the one starting with `ey` or `postgrest`)
3. Open `backend.js` in a text editor
4. Replace the empty strings at the top:

```javascript
// CONFIG: Paste your Supabase project URL and PUBLIC (anon) key here.
// Never paste your service_role (secret) key in the frontend.
const SUPABASE_URL = 'YOUR_PROJECT_URL_HERE';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY_HERE';
```

5. Save the file

### Step 4: Deploy the App
Upload your glimpsed folder to any static hosting:

**Option A: Netlify**
1. Drag your `glimpse` folder onto [netlify.com/drop](https://netlify.com/drop)
2. Or connect your GitHub repo to Netlify for auto-deploys

**Option B: GitHub Pages**
1. Push the `glimpse` folder to a GitHub repo
2. Enable GitHub Pages in repo settings
3. Set the source to `/(root)` and branch to `main`

### Step 5: Test the Sign-up/Login Flow
1. Open your deployed site
2. Click **Log in** in the header — the auth dialog appears
3. Click **Sign up** to create a new account (email + password)
4. Check your email for the confirmation link (Supabase sends this automatically)
5. Log in with your new credentials
6. The **Log in** button should disappear and your feed should load

### Step 6: Verify Media Uploads
1. Post a new photo or video via the compose button
2. Upload should use Supabase Storage bucket `media`
3. Photos/videos should appear in the feed with public URLs

### Step 7: Test on Real Devices
1. Find your local IP address (e.g., `ipconfig` in Windows terminal)
2. On your phone, open `http://YOUR_IP:8080` (or whatever port Netlify assigns)
3. Test sign-up, posting, and commenting across devices

---

## `schema.sql` (Full Database Setup)
Run this entire script in your Supabase SQL Editor:

```sql
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Profiles table (linked to Supabase Auth users)
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    bio TEXT DEFAULT '',
    follows UUID[] DEFAULT '{}',
    close_friends UUID[] DEFAULT '{}',
    likes UUID[] DEFAULT '{}',
    saved UUID[] DEFAULT '{}',
    seen UUID[] DEFAULT '{}',
    read TEXT[] DEFAULT '{}',
    dnd BOOLEAN DEFAULT FALSE,
    sleep BOOLEAN DEFAULT FALSE,
    "from" TEXT DEFAULT '23:00',
    "to" TEXT DEFAULT '07:00',
    uat BIGINT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Posts table
CREATE TABLE posts (
    id TEXT PRIMARY KEY,
    "by" UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    text TEXT DEFAULT '',
    img TEXT DEFAULT '',
    vid TEXT DEFAULT '',
    close BOOLEAN DEFAULT FALSE,
    story BOOLEAN DEFAULT FALSE,
    t BIGINT NOT NULL
);

-- Comments table
CREATE TABLE comments (
    id TEXT PRIMARY KEY,
    "by" UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    t BIGINT NOT NULL,
    post TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    parent TEXT DEFAULT NULL,
    "to" UUID DEFAULT NULL REFERENCES profiles(id) ON DELETE SET NULL
);

-- Chats table
CREATE TABLE chats (
    id TEXT PRIMARY KEY,
    name TEXT DEFAULT NULL,
    "group" BOOLEAN DEFAULT FALSE,
    members UUID[] NOT NULL
);

-- Messages table
CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    chat TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
    "by" UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    text TEXT DEFAULT '',
    share TEXT DEFAULT NULL,
    t BIGINT NOT NULL
);

-- Enable Row Level Security (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Profiles: Anyone can read profiles (to see friends/explore), users can update only their own profile
CREATE POLICY "Profiles are viewable by everyone" ON profiles FOR SELECT USING (true);
CREATE POLICY "Users can insert their own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update their own profile" ON profiles FOR UPDATE USING (auth.uid() = id);

-- Posts: Viewable if public OR author OR in author's close friends list
CREATE POLICY "Posts viewable based on privacy" ON posts FOR SELECT USING (
    NOT close
    OR "by" = auth.uid()
    OR auth.uid() = ANY(SELECT close_friends FROM profiles WHERE id = posts."by")
);
CREATE POLICY "Users can insert their own posts" ON posts FOR INSERT WITH CHECK ("by" = auth.uid());
CREATE POLICY "Users can delete their own posts" ON posts FOR DELETE USING ("by" = auth.uid());

-- Comments: Viewable if parent post is viewable
CREATE POLICY "Comments viewable if post is viewable" ON comments FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM posts WHERE posts.id = comments.post AND (
            NOT posts.close
            OR posts."by" = auth.uid()
            OR auth.uid() = ANY(SELECT close_friends FROM profiles WHERE id = posts."by")
        )
    )
);
CREATE POLICY "Users can insert their own comments" ON comments FOR INSERT WITH CHECK ("by" = auth.uid());
CREATE POLICY "Users can delete their own comments" ON comments FOR DELETE USING ("by" = auth.uid());

-- Chats: Viewable and insertable only by chat members
CREATE POLICY "Chats viewable by members" ON chats FOR SELECT USING (auth.uid() = ANY(members));
CREATE POLICY "Chats insertable by members" ON chats FOR INSERT WITH CHECK (auth.uid() = ANY(members));
CREATE POLICY "Chats updatable by members" ON chats FOR UPDATE USING (auth.uid() = ANY(members));

-- Messages: Viewable and insertable only by chat members
CREATE POLICY "Messages viewable by chat members" ON messages FOR SELECT USING (
    EXISTS (SELECT 1 FROM chats WHERE chats.id = messages.chat AND auth.uid() = ANY(chats.members))
);
CREATE POLICY "Messages insertable by chat members" ON messages FOR INSERT WITH CHECK (
    "by" = auth.uid() AND EXISTS (SELECT 1 FROM chats WHERE chats.id = messages.chat AND auth.uid() = ANY(chats.members))
);
CREATE POLICY "Messages deletable by author" ON messages FOR DELETE USING ("by" = auth.uid());

-- Storage Bucket Setup
-- In your Supabase dashboard, go to Storage → New Bucket named 'media'
-- Set it as public (toggle "Public bucket" on)
-- Then run these policies:
INSERT INTO storage.buckets (id, name, public) VALUES ('media', 'media', true);
CREATE POLICY "Media public access" ON storage.objects FOR SELECT USING (bucket_id = 'media');
CREATE POLICY "Media auth upload" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'media' AND auth.role() = 'authenticated');
```

---

## File Reference

| File | Purpose |
|------|---------|
| `index.html` | Main UI — includes Supabase CDN v2, auth dialog, and app logic |
| `backend.js` | Core layer — Supabase client + localStorage fallback, auth, db, media |
| `schema.sql` | Database tables + 11 RLS policies for data access control |

---

## How the Supabase Integration Works

### Architecture
- **Dual-mode**: When `SUPABASE_URL` and `SUPABASE_ANON_KEY` are both set, the app uses Supabase for everything. When they're empty, it falls back to localStorage/IndexedDB.
- **Backward compatible**: The app works perfectly without any Supabase config — all data stays in the current browser.

### Auth Flow
- `auth.signIn(email, password)` → Supabase `signInWithPassword` or local accounts array
- `auth.signUp(email, password, username)` → Supabase `signUp` + profile row creation
- `auth.currentUser()` → Gets user from Supabase Auth or local storage
- `auth.signOut()` → Supabase signOut or sets local `OUT` marker

### Database Routes
- `db.set(path, doc)` → Supabase upsert or localStorage writeLocal
- `db.remove(path)` → Supabase delete or localStorage deletion
- `db.subscribe(path, cb)` → Supabase real-time channel or local hydrateLocal

### Media Flow
- `media.upload(blob)` → Supabase Storage `from('media').upload()` or IndexedDB
- `media.url(id)` → Supabase public URL or local `URL.createObjectURL`

---

## RLS Policy Summary

| Table | What It Controls |
|-------|-----------------|
| `profiles` | Everyone can read; users can insert/update their own |
| `posts` | Viewable if NOT close, OR author, OR in author's close_friends list |
| `comments` | Only visible if parent post is viewable |
| `chats` | Only viewable/insertable by members |
| `messages` | Only viewable/insertable by chat members; deletable by author |

---

## Troubleshooting

**Sign-up says "Check your email for a confirmation link."**
- This is normal — Supabase sends a confirmation email. The user can still log in even without confirming, or you can configure email confirmations in the Supabase dashboard.

**Posts/comments not showing for other users**
- Check the RLS policies are applied. The "Posts viewable based on privacy" policy requires the `close_friends` array to be populated in profiles.

**Media upload fails**
- Ensure the `media` storage bucket exists and is set as public in the Supabase dashboard.
- The upload policy requires `auth.role() = 'authenticated'` — user must be logged in.

**App shows "Couldn't reach the server"**
- Verify `SUPABASE_URL` and `SUPABASE_ANON_KEY` are correctly pasted in `backend.js` (no extra spaces, correct protocol `https://`).
- Make sure the Supabase project is active (not paused/disabled).

---

## 🤖 Generated with [Claude Code](https://claude.com/claude-code)