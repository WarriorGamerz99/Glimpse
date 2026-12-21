-- Glimpse Database Setup Script for Supabase
-- Run this in your Supabase SQL Editor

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

-- Storage Bucket Setup (run via SQL or Supabase dashboard Storage -> New Bucket named 'media')
-- INSERT INTO storage.buckets (id, name, public) VALUES ('media', 'media', true);
-- CREATE POLICY "Media public access" ON storage.objects FOR SELECT USING (bucket_id = 'media');
-- CREATE POLICY "Media auth upload" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'media' AND auth.role() = 'authenticated');
