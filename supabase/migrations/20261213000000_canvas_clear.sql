-- Apagar o quadro inteiro de uma vez.
-- clear_canvas() apaga todas as ações e avisa os navegadores com UM broadcast
-- (evento CLEAR em canvas:shared), em vez de um aviso por linha apagada.

create or replace function public.broadcast_canvas_strokes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, realtime
as $broadcast$
begin
  -- Durante clear_canvas() o aviso individual de cada linha é dispensado.
  if TG_OP = 'DELETE' and coalesce(current_setting('app.canvas_clearing', true), '') = 'on' then
    return OLD;
  end if;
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

create or replace function public.clear_canvas()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, realtime
as $$
declare
  v_count integer;
begin
  perform set_config('app.canvas_clearing', 'on', true);
  delete from public.canvas_strokes where true;
  get diagnostics v_count = row_count;
  perform set_config('app.canvas_clearing', 'off', true);
  perform realtime.send(
    payload => jsonb_build_object('eventType', 'CLEAR', 'cleared', v_count, 'at', now()),
    event => 'CLEAR',
    topic => 'canvas:shared',
    private => false
  );
  return v_count;
end;
$$;
revoke all on function public.clear_canvas() from public, anon, authenticated;
grant execute on function public.clear_canvas() to service_role;
