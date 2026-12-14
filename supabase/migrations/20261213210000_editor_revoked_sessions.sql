-- Sessões do editor encerradas pelo botão "Sair": o cookie assinado deixa de valer antes de expirar.
create table if not exists public.site_editor_revoked_sessions (
  token_hash text primary key check (char_length(token_hash) = 64),
  expires_at timestamptz not null
);

alter table public.site_editor_revoked_sessions enable row level security;
revoke all on public.site_editor_revoked_sessions from anon, authenticated;
grant select, insert, delete on public.site_editor_revoked_sessions to service_role;
