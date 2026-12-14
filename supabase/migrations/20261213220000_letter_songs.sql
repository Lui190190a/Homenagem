-- Músicas que tocam quando cada pessoa abre a carta (vídeos do YouTube escolhidos no editor).
create table if not exists public.site_letter_songs (
  id uuid primary key default gen_random_uuid(),
  person_id text not null check (char_length(person_id) between 1 and 80),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null default '' check (char_length(title) <= 160),
  start_seconds integer not null default 0 check (start_seconds between 0 and 36000),
  created_at timestamptz not null default now(),
  unique (person_id, youtube_id)
);

create index if not exists site_letter_songs_person_idx on public.site_letter_songs (person_id, created_at);

alter table public.site_letter_songs enable row level security;
revoke all on public.site_letter_songs from anon, authenticated;
grant select, insert, update, delete on public.site_letter_songs to service_role;
