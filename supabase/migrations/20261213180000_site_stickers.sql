create table if not exists public.site_sticker_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  object_path text not null unique check (object_path ~ '^assets/[0-9a-f-]{36}\.png$'),
  created_at timestamptz not null default now()
);

create table if not exists public.site_sticker_placements (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.site_sticker_assets(id) on delete cascade,
  target_type text not null check (target_type in ('home', 'envelope', 'gate', 'letter')),
  person_id text,
  layer text not null default 'front' check (layer in ('behind', 'front')),
  x numeric(6,3) not null default 50 check (x between 0 and 100),
  y numeric(6,3) not null default 50 check (y between 0 and 100),
  width numeric(6,3) not null default 20 check (width between 1 and 100),
  rotation numeric(6,2) not null default 0 check (rotation between -180 and 180),
  z_index smallint not null default 0 check (z_index between -20 and 20),
  created_at timestamptz not null default now(),
  constraint site_sticker_target_person check (
    (target_type = 'home' and person_id is null)
    or (target_type <> 'home' and person_id is not null and char_length(person_id) between 1 and 80)
  )
);

create index if not exists site_sticker_placements_target_idx
  on public.site_sticker_placements (target_type, person_id, z_index);

create table if not exists public.site_editor_login_windows (
  client_key text not null,
  bucket_started_at timestamptz not null,
  attempts integer not null default 0,
  primary key (client_key, bucket_started_at)
);

alter table public.site_sticker_assets enable row level security;
alter table public.site_sticker_placements enable row level security;
alter table public.site_editor_login_windows enable row level security;

revoke all on public.site_sticker_assets from anon, authenticated;
revoke all on public.site_sticker_placements from anon, authenticated;
revoke all on public.site_editor_login_windows from anon, authenticated;
grant select, insert, update, delete on public.site_sticker_assets to service_role;
grant select, insert, update, delete on public.site_sticker_placements to service_role;

create or replace function public.allow_site_editor_login(
  p_client_key text,
  p_limit integer default 6,
  p_window_seconds integer default 900
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_bucket_started_at timestamptz;
  v_attempts integer;
begin
  if p_client_key is null or p_client_key = '' or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'Invalid rate limit parameters';
  end if;

  v_bucket_started_at := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );

  insert into public.site_editor_login_windows as current_window (client_key, bucket_started_at, attempts)
  values (p_client_key, v_bucket_started_at, 1)
  on conflict (client_key, bucket_started_at)
  do update set attempts = current_window.attempts + 1
  returning attempts into v_attempts;

  delete from public.site_editor_login_windows
  where bucket_started_at < now() - interval '1 day';

  return v_attempts <= p_limit;
end;
$$;

revoke all on function public.allow_site_editor_login(text, integer, integer) from public, anon, authenticated;
grant execute on function public.allow_site_editor_login(text, integer, integer) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-stickers', 'site-stickers', true, 8388608, array['image/png'])
on conflict (id) do nothing;