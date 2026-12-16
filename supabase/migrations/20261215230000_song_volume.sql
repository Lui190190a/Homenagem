alter table public.site_letter_songs add column if not exists volume smallint not null default 100 check (volume between 10 and 150);
