create table if not exists public.canvas_strokes (
  id bigint generated always as identity primary key,
  client_id uuid not null unique,
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  line_width smallint not null check (line_width between 1 and 32),
  points jsonb not null check (
    case when jsonb_typeof(points) = 'array' then jsonb_array_length(points) between 1 and 500 else false end
  ),
  created_at timestamptz not null default now()
);

create index if not exists canvas_strokes_created_at_idx
  on public.canvas_strokes (created_at, id);

alter table public.canvas_strokes enable row level security;
revoke all on public.canvas_strokes from anon, authenticated;
grant select, insert on public.canvas_strokes to service_role;
grant usage, select on sequence public.canvas_strokes_id_seq to service_role;

create table if not exists public.canvas_rate_limit_windows (
  client_key text not null,
  bucket_started_at timestamptz not null,
  attempts integer not null default 0,
  primary key (client_key, bucket_started_at)
);
alter table public.canvas_rate_limit_windows enable row level security;
revoke all on public.canvas_rate_limit_windows from anon, authenticated;

create or replace function public.allow_canvas_write(
  p_client_key text,
  p_limit integer default 30,
  p_window_seconds integer default 60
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
  insert into public.canvas_rate_limit_windows as current_window (client_key, bucket_started_at, attempts)
  values (p_client_key, v_bucket_started_at, 1)
  on conflict (client_key, bucket_started_at)
  do update set attempts = current_window.attempts + 1
  returning attempts into v_attempts;
  delete from public.canvas_rate_limit_windows
  where bucket_started_at < now() - interval '1 day';
  return v_attempts <= p_limit;
end;
$$;
revoke all on function public.allow_canvas_write(text, integer, integer) from public, anon, authenticated;
grant execute on function public.allow_canvas_write(text, integer, integer) to service_role;

create or replace function public.broadcast_canvas_strokes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, realtime
as $broadcast$
begin
  perform realtime.send(
    payload => jsonb_build_object(
      'schema', TG_TABLE_SCHEMA,
      'table', TG_TABLE_NAME,
      'commit_timestamp', now(),
      'eventType', TG_OP,
      'new', case when TG_OP = 'DELETE' then null else to_jsonb(NEW) end,
      'old', case when TG_OP = 'INSERT' then null else to_jsonb(OLD) end
    ),
    event => TG_OP,
    topic => 'canvas:shared',
    private => false
  );
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$broadcast$;
revoke all on function public.broadcast_canvas_strokes() from public, anon, authenticated;

drop trigger if exists canvas_strokes_broadcast_insert on public.canvas_strokes;
create trigger canvas_strokes_broadcast_insert
after insert on public.canvas_strokes
for each row execute function public.broadcast_canvas_strokes();

drop trigger if exists canvas_strokes_broadcast_delete on public.canvas_strokes;
create trigger canvas_strokes_broadcast_delete
after delete on public.canvas_strokes
for each row execute function public.broadcast_canvas_strokes();

create or replace function public.prune_canvas_strokes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  delete from public.canvas_strokes
  where id in (
    select id from public.canvas_strokes
    order by id desc
    offset 1000
  );
  return null;
end;
$$;
revoke all on function public.prune_canvas_strokes() from public, anon, authenticated;

drop trigger if exists canvas_strokes_prune_history on public.canvas_strokes;
create trigger canvas_strokes_prune_history
after insert on public.canvas_strokes
for each row execute function public.prune_canvas_strokes();
