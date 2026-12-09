alter table public.canvas_strokes
  add column if not exists owner_id uuid;

alter table public.canvas_strokes
  add column if not exists action_type text not null default 'stroke';

do $migration$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.canvas_strokes'::regclass
      and conname = 'canvas_strokes_action_type_check'
  ) then
    alter table public.canvas_strokes
      add constraint canvas_strokes_action_type_check
      check (action_type in ('stroke', 'fill'));
  end if;
end;
$migration$;

create index if not exists canvas_strokes_owner_history_idx
  on public.canvas_strokes (owner_id, id desc)
  where owner_id is not null;

grant delete on public.canvas_strokes to service_role;
