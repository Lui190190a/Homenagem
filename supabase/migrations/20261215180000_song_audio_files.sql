-- Músicas em arquivo (MP3 etc.) além dos links do YouTube.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-music', 'site-music', true, 31457280, array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

alter table public.site_letter_songs alter column youtube_id drop not null;
alter table public.site_letter_songs
  add column if not exists audio_path text check (audio_path ~ '^audio/[0-9a-f-]{36}\.(mp3|m4a|aac|ogg|wav)$');
alter table public.site_letter_songs
  drop constraint if exists site_letter_songs_one_source;
alter table public.site_letter_songs
  add constraint site_letter_songs_one_source check (num_nonnulls(youtube_id, audio_path) = 1);
create unique index if not exists site_letter_songs_person_audio_uniq on public.site_letter_songs (person_id, audio_path) where audio_path is not null;
