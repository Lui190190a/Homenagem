-- Durable raster checkpoint plus a short, per-device undo journal.
-- Migration only: review before running against the production Supabase project.
create table if not exists public.canvas_state (
  id smallint primary key default 1 check (id = 1),
  png_data_url text not null,
  width integer not null check (width between 1 and 2200),
  height integer not null check (height between 1 and 1600),
  updated_at timestamptz not null default now()
);

create table if not exists public.canvas_undo (
  client_id uuid primary key,
  owner_id uuid not null,
  action jsonb not null,
  before_png_data_url text not null,
  created_at timestamptz not null default now()
);

create index if not exists canvas_undo_owner_created_idx
  on public.canvas_undo (owner_id, created_at desc);

alter table public.canvas_state enable row level security;
alter table public.canvas_undo enable row level security;
revoke all on public.canvas_state, public.canvas_undo from anon, authenticated;
grant select, insert, update, delete on public.canvas_state, public.canvas_undo to service_role;

-- Keep only the last three reversible actions for each device.
create or replace function public.trim_canvas_undo()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  delete from public.canvas_undo
  where client_id in (
    select client_id
    from public.canvas_undo
    where owner_id = new.owner_id
    order by created_at desc, client_id desc
    offset 3
  );
  return null;
end;
$$;
revoke all on function public.trim_canvas_undo() from public, anon, authenticated;

drop trigger if exists canvas_undo_trim_owner_history on public.canvas_undo;
create trigger canvas_undo_trim_owner_history
after insert on public.canvas_undo
for each row execute function public.trim_canvas_undo();

-- The server API must use a transaction/RPC when updating canvas_state and
-- canvas_undo together; this table definition alone does not change live behavior.
