-- Run this in Supabase SQL Editor

create table if not exists public.email_leads (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  source text default 'signup',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.films (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  poster_url text not null,
  video_url text,
  category text default 'Popular',
  release_year int,
  created_by uuid references auth.users(id),
  created_at timestamptz default now()
);

alter table public.email_leads enable row level security;
alter table public.user_profiles enable row level security;
alter table public.films enable row level security;

drop policy if exists "public can capture leads" on public.email_leads;
create policy "public can capture leads"
on public.email_leads for insert to anon, authenticated
with check (true);

drop policy if exists "public can read leads for upsert flow" on public.email_leads;
create policy "public can read leads for upsert flow"
on public.email_leads for select to anon, authenticated
using (true);

drop policy if exists "public can update own lead by email" on public.email_leads;
create policy "public can update own lead by email"
on public.email_leads for update to anon, authenticated
using (true) with check (true);

drop policy if exists "users can manage own profile" on public.user_profiles;
create policy "users can manage own profile"
on public.user_profiles for all to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "everyone can read films" on public.films;
create policy "everyone can read films"
on public.films for select to anon, authenticated
using (true);

drop policy if exists "authenticated can upload films" on public.films;
create policy "authenticated can upload films"
on public.films for insert to authenticated
with check (auth.uid() = created_by);

-- Comments table for film discussions
create table if not exists public.film_comments (
  id uuid primary key default gen_random_uuid(),
  film_title text not null,
  user_id text, -- Can be UUID (real auth) or email string (dev mode)
  user_email text,
  user_name text,
  user_avatar text,
  comment text not null,
  reply_to uuid,
  created_at timestamptz default now()
);

alter table public.film_comments enable row level security;

drop policy if exists "everyone can read film comments" on public.film_comments;
create policy "everyone can read film comments"
on public.film_comments for select to anon, authenticated
using (true);

drop policy if exists "anyone can create film comments" on public.film_comments;
create policy "anyone can create film comments"
on public.film_comments for insert to anon, authenticated
with check (true);

drop policy if exists "anyone can delete own film comments" on public.film_comments;
create policy "anyone can delete own film comments"
on public.film_comments for delete to anon, authenticated
using (true);

drop policy if exists "anyone can update own film comments" on public.film_comments;
create policy "anyone can update own film comments"
on public.film_comments for update to anon, authenticated
using (true);

-- Film reactions (likes/dislikes)
create table if not exists public.film_reactions (
  id uuid primary key default gen_random_uuid(),
  film_title text not null,
  user_id uuid references auth.users(id) on delete cascade,
  reaction_type text not null check (reaction_type in ('like', 'dislike')),
  account_name text,
  profile_name text,
  created_at timestamptz default now()
);

alter table public.film_reactions enable row level security;

drop policy if exists "everyone can read film reactions" on public.film_reactions;
create policy "everyone can read film reactions"
on public.film_reactions for select to anon, authenticated
using (true);

drop policy if exists "authenticated can create film reactions" on public.film_reactions;
create policy "authenticated can create film reactions"
on public.film_reactions for insert to authenticated
with check (auth.uid() = user_id);
