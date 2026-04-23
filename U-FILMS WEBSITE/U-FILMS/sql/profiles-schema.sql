-- Run in Supabase SQL editor for DB-backed profile switching.

create table if not exists public.user_profiles_profiles (
  id text primary key,
  user_id uuid not null,
  name text not null,
  avatar_url text,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists user_profiles_profiles_user_id_idx on public.user_profiles_profiles (user_id);

