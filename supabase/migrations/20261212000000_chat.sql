-- Chat ao vivo da turma.
-- As mensagens só entram pela API (service_role). O navegador não lê a tabela:
-- recebe novas mensagens pelo broadcast do Realtime no tópico chat:shared,
-- emitido pelo próprio banco a cada insert/delete.

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  client_id uuid not null unique,
  author_name text not null check (char_length(author_name) between 1 and 24),
  body text not null check (char_length(body) between 1 and 400),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_created_at_idx
  on public.chat_messages (created_at, id);

alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;
grant select, insert, delete on public.chat_messages to service_role;
grant usage, select on sequence public.chat_messages_id_seq to service_role;

create or replace function public.broadcast_chat_messages()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, realtime
as $broadcast$
begin
  perform realtime.send(
    payload => jsonb_build_object(
      'eventType', TG_OP,
      'new', case when TG_OP = 'DELETE' then null else to_jsonb(NEW) end,
      'old', case when TG_OP = 'INSERT' then null else jsonb_build_object('id', OLD.id) end
    ),
    event => TG_OP,
    topic => 'chat:shared',
    private => false
  );
  if TG_OP = 'DELETE' then return OLD; end if;
  return NEW;
end;
$broadcast$;
revoke all on function public.broadcast_chat_messages() from public, anon, authenticated;

drop trigger if exists chat_messages_broadcast_insert on public.chat_messages;
create trigger chat_messages_broadcast_insert
after insert on public.chat_messages
for each row execute function public.broadcast_chat_messages();

drop trigger if exists chat_messages_broadcast_delete on public.chat_messages;
create trigger chat_messages_broadcast_delete
after delete on public.chat_messages
for each row execute function public.broadcast_chat_messages();

-- Guarda só as 500 mensagens mais recentes.
create or replace function public.prune_chat_messages()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  delete from public.chat_messages
  where id in (select id from public.chat_messages order by id desc offset 500);
  return null;
end;
$$;
revoke all on function public.prune_chat_messages() from public, anon, authenticated;

drop trigger if exists chat_messages_prune_history on public.chat_messages;
create trigger chat_messages_prune_history
after insert on public.chat_messages
for each row execute function public.prune_chat_messages();
