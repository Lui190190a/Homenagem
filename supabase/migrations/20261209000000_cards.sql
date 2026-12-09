create table if not exists public.cards (
  id text primary key,
  position integer not null default 0,
  name text not null,
  theme text not null check (theme in ('cosmos', 'arcade')),
  theme_label text not null,
  subtitle text not null,
  card_note text not null,
  symbol text not null,
  question text not null,
  answers text[] not null,
  typo_tolerance smallint not null default 0 check (typo_tolerance between 0 and 3),
  letter jsonb not null,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.cards enable row level security;
revoke all on public.cards from anon, authenticated;
grant select on public.cards to service_role;

create table if not exists public.unlock_attempt_windows (
  client_key text not null,
  bucket_started_at timestamptz not null,
  attempts integer not null default 0,
  primary key (client_key, bucket_started_at)
);

alter table public.unlock_attempt_windows enable row level security;
revoke all on public.unlock_attempt_windows from anon, authenticated;

create or replace function public.allow_unlock_attempt(
  p_client_key text,
  p_limit integer default 10,
  p_window_seconds integer default 600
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

  insert into public.unlock_attempt_windows as current_window (client_key, bucket_started_at, attempts)
  values (p_client_key, v_bucket_started_at, 1)
  on conflict (client_key, bucket_started_at)
  do update set attempts = current_window.attempts + 1
  returning attempts into v_attempts;

  delete from public.unlock_attempt_windows
  where bucket_started_at < now() - interval '1 day';

  return v_attempts <= p_limit;
end;
$$;

revoke all on function public.allow_unlock_attempt(text, integer, integer) from public, anon, authenticated;
grant execute on function public.allow_unlock_attempt(text, integer, integer) to service_role;

insert into public.cards (
  id, position, name, theme, theme_label, subtitle, card_note, symbol, question,
  answers, typo_tolerance, letter, is_published
)
values
(
  'cosmos',
  1,
  'Pessoa 01',
  'cosmos',
  'céu, estrelas & constelações',
  'Para quem transforma pequenos instantes em um universo inteiro.',
  'uma memória entre tantas estrelas',
  '✧',
  'Qual era a palavra escolhida como nosso código secreto de teste?',
  array['girassol'],
  1,
  jsonb_build_object(
    'date', 'dezembro de 2026',
    'heading', 'Tem coisas que o tempo não apaga.',
    'paragraphs', jsonb_build_array(
      'Oi, Pessoa 01,',
      'É estranho pensar que uma fase que parecia tão longa chegou ao fim. No meio de aulas, trabalhos, conversas e dias que pareciam todos iguais, a gente acabou construindo lembranças que não cabem direito em uma fotografia.',
      'Talvez eu não consiga explicar exatamente o quanto foi bom dividir esse pedaço da caminhada com você. Só queria deixar registrado que sua presença fez diferença — inclusive nos momentos mais simples, daqueles que a gente nem percebe que vai sentir falta.',
      'Quando a vida levar cada um para um lado, espero que você encontre motivos novos para sorrir, pessoas que reconheçam o quanto você é especial e caminhos que tenham a sua cara. E, de vez em quando, que se lembre de que existiu uma turma que teve a sorte de cruzar o seu caminho.'
    ),
    'signoff', 'Com carinho,',
    'signature', 'alguém que teve sorte de dividir esse capítulo com você.'
  ),
  true
),
(
  'arcade',
  2,
  'Pessoa 02',
  'arcade',
  'jogos, pixels & nostalgia',
  'Para quem deixa qualquer fase mais divertida.',
  'player 02 · memória desbloqueável',
  '▣',
  'Qual era o nome do personagem inventado para esta demonstração?',
  array['pixel'],
  1,
  jsonb_build_object(
    'date', 'dezembro de 2026',
    'heading', 'Essa fase foi melhor com você.',
    'paragraphs', jsonb_build_array(
      'Oi, Pessoa 02,',
      'Se esses anos fossem um jogo, com certeza teriam fases difíceis, missões inesperadas e algumas partes que a gente repetiria só pela diversão. Mas uma coisa é certa: encontrar pessoas como você fez essa jornada valer muito mais a pena.',
      'Obrigado pelas conversas, pelas risadas e por todos aqueles momentos que talvez parecessem pequenos na hora, mas que agora fazem parte de uma história enorme. Nem tudo saiu como planejado, e talvez seja justamente isso que torne essas lembranças tão nossas.',
      'Que a próxima fase venha cheia de descobertas, oportunidades e histórias boas para contar. Mesmo que os caminhos mudem, espero que a gente nunca perca a capacidade de olhar para trás e sorrir pelo que viveu.'
    ),
    'signoff', 'Com muito carinho,',
    'signature', 'alguém que não esquece os bons momentos dessa partida.'
  ),
  true
)
on conflict (id) do nothing;
