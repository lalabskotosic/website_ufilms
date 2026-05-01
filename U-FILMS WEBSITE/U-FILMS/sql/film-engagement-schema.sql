-- Run this in Supabase SQL editor.
-- Creates reaction/comment tables tied to films by title.

create table if not exists public.film_reactions (
  id uuid primary key default gen_random_uuid(),
  film_title text not null,
  reaction_type text not null check (reaction_type in ('like', 'dislike')),
  account_name text not null,
  profile_name text,
  created_at timestamptz not null default now()
);

create index if not exists film_reactions_film_title_idx on public.film_reactions (film_title);

create table if not exists public.film_comments (
  id uuid primary key default gen_random_uuid(),
  film_title text not null,
  comment_text text not null,
  account_name text not null,
  profile_name text,
  user_id uuid,
  user_email text,
  user_name text,
  comment text,
  created_at timestamptz not null default now()
);

create index if not exists film_comments_film_title_idx on public.film_comments (film_title);

