# Cartas da Turma — arquivo de memórias

Site estático servido pelo Vercel, com cartas carregadas do Supabase e respostas verificadas em funções de servidor.

## Executar localmente

O site chama as funções `/api/cards` e `/api/unlock`, então abrir `index.html` diretamente não fornece o backend necessário. Instale o Vercel CLI e execute com as variáveis de ambiente configuradas:

```powershell
vercel dev
```

## Publicar no Vercel

1. Importe `Lui190190a/Homenagem` na sua conta Vercel.
2. Use framework **Other**, diretório raiz do projeto e nenhum comando de build ou diretório de saída.
3. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` para Production, Preview e Development.
4. Faça deploy; alterações na branch `main` serão implantadas automaticamente.

`SUPABASE_SERVICE_ROLE_KEY` é segredo: não a coloque no GitHub, no JavaScript do navegador nem em variáveis `NEXT_PUBLIC_*`.

## Supabase e cartas

A migração `supabase/migrations/20261209000000_cards.sql` cria `public.cards`, ativa RLS, restringe o acesso direto e instala o limitador de tentativas. Execute-a no SQL Editor de um projeto novo; no projeto Supabase existente desta homenagem, ela já foi aplicada.

As duas cartas inseridas pela migração são exemplos fictícios. Edite `public.cards` no Table Editor para personalizar os campos. As respostas e o conteúdo integral das cartas ficam no banco e só são consultados pelas funções de servidor; as mensagens reais não devem ser incluídas em commits.

Campos principais: `id`, `position`, `name`, `theme`, `theme_label`, `subtitle`, `card_note`, `symbol`, `question`, `answers`, `typo_tolerance`, `letter` (JSON com `date`, `heading`, `paragraphs`, `signoff` e `signature`) e `is_published`.

## Mural colaborativo

A página `canvas.html` oferece um quadro único para a turma, com desenho sincronizado em tempo real pelo Supabase Realtime (WebSocket) e histórico persistido. O banco conserva os 1.000 traços mais recentes. A migração `supabase/migrations/20261209000001_shared_canvas.sql` cria as tabelas, políticas, funções de limite de escrita e broadcasts; ela já foi aplicada ao projeto Supabase desta homenagem e deve ser executada em projetos novos depois da migração de cartas.

O navegador usa apenas a chave publicável do Supabase. A chave `SUPABASE_SERVICE_ROLE_KEY` permanece no servidor e é necessária para as funções `/api/canvas`.

## Endpoints

- `GET /api/cards`: retorna somente os dados públicos das cartas publicadas.
- `POST /api/unlock`: verifica a resposta no servidor e devolve a carta quando correta. Limita tentativas a 10 por endereço IP a cada 10 minutos.
- `GET /api/canvas`: carrega os traços salvos no mural.
- `POST /api/canvas`: valida e salva um traço; limita gravações a 30 por endereço IP por minuto.

## Arquivos e acessibilidade

- `index.html`, `styles.css`, `motion.css` e `script.js`: site estático, animações e interação.
- `api/cards.js` e `api/unlock.js`: funções do Vercel.
- `api/canvas.js`, `canvas.html`, `canvas.css` e `canvas.js`: API e interface do mural compartilhado.
- `lib/supabase.js`: cliente REST do Supabase usado apenas no servidor.
- `supabase/migrations/20261209000000_cards.sql`: schema e dados fictícios iniciais.

A preferência `prefers-reduced-motion` reduz as animações. As fontes usam alternativas do sistema quando Google Fonts não está disponível.
# Cartas da Turma — arquivo de memórias

Site estático servido pelo Vercel, com cartas carregadas do Supabase e respostas verificadas em funções de servidor.

## Executar localmente

O site chama as funções `/api/cards` e `/api/unlock`, então abrir `index.html` diretamente não fornece o backend necessário. Instale o Vercel CLI e execute com as variáveis de ambiente configuradas:

```powershell
vercel dev
```

## Publicar no Vercel

1. Importe `Lui190190a/Homenagem` na sua conta Vercel.
2. Use framework **Other**, diretório raiz do projeto e nenhum comando de build ou diretório de saída.
3. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` para Production, Preview e Development.
4. Faça deploy; alterações na branch `main` serão implantadas automaticamente.

`SUPABASE_SERVICE_ROLE_KEY` é segredo: não a coloque no GitHub, no JavaScript do navegador nem em variáveis `NEXT_PUBLIC_*`.

## Supabase e cartas

A migração `supabase/migrations/20261209000000_cards.sql` cria `public.cards`, ativa RLS, restringe o acesso direto e instala o limitador de tentativas. Execute-a no SQL Editor de um projeto novo; no projeto Supabase existente desta homenagem, ela já foi aplicada.

As duas cartas inseridas pela migração são exemplos fictícios. Edite `public.cards` no Table Editor para personalizar os campos. As respostas e o conteúdo integral das cartas ficam no banco e só são consultados pelas funções de servidor; as mensagens reais não devem ser incluídas em commits.

Campos principais: `id`, `position`, `name`, `theme`, `theme_label`, `subtitle`, `card_note`, `symbol`, `question`, `answers`, `typo_tolerance`, `letter` (JSON com `date`, `heading`, `paragraphs`, `signoff` e `signature`) e `is_published`.

## Endpoints

- `GET /api/cards`: retorna somente os dados públicos das cartas publicadas.
- `POST /api/unlock`: verifica a resposta no servidor e devolve a carta quando correta. Limita tentativas a 10 por endereço IP a cada 10 minutos.

## Arquivos e acessibilidade

- `index.html`, `styles.css`, `motion.css` e `script.js`: site estático, animações e interação.
- `api/cards.js` e `api/unlock.js`: funções do Vercel.
- `lib/supabase.js`: cliente REST do Supabase usado apenas no servidor.
- `supabase/migrations/20261209000000_cards.sql`: schema e dados fictícios iniciais.

A preferência `prefers-reduced-motion` reduz as animações. As fontes usam alternativas do sistema quando Google Fonts não está disponível.
