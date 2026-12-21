-- Glimpse Supabase Setup Script
-- Run this in your Supabase project's SQL Editor

-- 1. Enable UUID extension
create extension if not exists "uuid-ossp";

-- 2. Profiles table (linked to auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  email text unique not null,
  bio text default '',
  follows uuid[] default '{}',
  close_friends uuid[] default '{}',
  likes text[] default '{}',
  saved text[] default '{}',
  seen text[] default '{}',
  read text[] default '{}',
  dnd boolean default false,
  sleep boolean default false,
  "from" text default '23:00',
  "to" text default '07:00',
  uat bigint default 0
);

-- 3. Posts table
create table posts (
  id text primary key,
  "by" uuid not null references profiles(id) on delete cascade,
  text text default '',
  img text default '',
  vid text default '',
  "close" boolean default false,
  story boolean default false,
  t bigint not null
);

-- 4. Comments table
create table comments (
  id text primary key,
  "by" uuid not null references profiles(id) on delete cascade,
  text text not null,
  t bigint not null,
  post text not null references posts(id) on delete cascade,
  parent text default '',
  "to" uuid default null references profiles(id) on delete set null
);

-- 5. Chats table
create table chats (
  id text primary key,
  name text default '',
  "group" boolean default false,
  members uuid[] not null
);

-- 6. Messages table
create table messages (
  id text primary key,
  chat text not null references chats(id) on delete cascade,
  "by" uuid not null references profiles(id) on delete cascade,
  text text default '',
  share text default '',
  t bigint not null
);

-- 7. Enable Row Level Security (RLS) on all tables
alter table profiles enable row level security;
alter table posts enable row level security;
alter table comments enable row level security;
alter table chats enable row level security;
alter table messages enable row level security;

-- 8. RLS Policies

-- Profiles: anyone can read, users can update their own
create policy "Public profiles are viewable by everyone" on profiles for select using (true);
create policy "Users can insert their own profile" on profiles for insert with check (auth.uid() = id);
create policy "Users can update their own profile" on profiles for update using (auth.uid() = id);

-- Posts: viewable if not close friends only, OR author, OR viewer is in author's close_friends list
create policy "Posts are viewable by everyone with access" on posts for select using (
  not "close"
  or "by" = auth.uid()
  or exists (
    select 1 from profiles
    where profiles.id = posts."by"
    and auth.uid() = any(profiles.close_friends)
  )
);
create policy "Users can insert their own posts" on posts for insert with check (auth.uid() = "by");
create policy "Users can delete their own posts" on posts for delete using (auth.uid() = "by");

-- Comments: viewable if post is viewable
create policy "Comments are viewable" on comments for select using (
  exists (
    select 1 from posts where posts.id = comments.post
  )
);
create policy "Users can insert comments" on comments for insert with check (auth.uid() = "by");
create policy "Users can delete their comments" on comments for delete using (auth.uid() = "by");

-- Chats: viewable and insertable if member
create policy "Chats viewable by members" on chats for select using (auth.uid() = any(members));
create policy "Chats insertable by members" on chats for insert with check (auth.uid() = any(members));
create policy "Chats updateable by members" on chats for update using (auth.uid() = any(members));

-- Messages: viewable and insertable if chat member
create policy "Messages viewable by chat members" on messages for select using (
  exists (
    select 1 from chats where chats.id = messages.chat and auth.uid() = any(chats.members)
  )
);
create policy "Messages insertable by chat members" on messages for insert with check (auth.uid() = "by");

-- 9. Storage bucket for media
insert into storage.buckets (id, name, public) values ('media', 'media', true)
on conflict (id) do nothing;

create policy "Media is publicly accessible" on storage.objects for select using (bucket_id = 'media');
create policy "Authenticated users can upload media" on storage.objects for insert with check (bucket_id = 'media' and auth.role() = 'authenticated');
