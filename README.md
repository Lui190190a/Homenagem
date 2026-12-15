# Cartas da Turma — arquivo de memórias

Site estático servido pelo Vercel, com cartas carregadas do Supabase e respostas verificadas em funções de servidor.

## Executar localmente

O site chama as funções /api/cards, /api/unlock e /api/canvas, então abrir index.html diretamente não fornece o backend necessário. Instale o Vercel CLI, configure as variáveis de ambiente e execute vercel dev no PowerShell.

## Publicar no Vercel

1. Importe Lui190190a/Homenagem na sua conta Vercel.
2. Use framework Other, diretório raiz do projeto e nenhum comando de build ou diretório de saída.
3. Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para Production, Preview e Development.
4. Faça deploy; alterações na branch main serão implantadas automaticamente.

SUPABASE_SERVICE_ROLE_KEY é segredo: não a coloque no GitHub, no JavaScript do navegador nem em variáveis NEXT_PUBLIC_*.

## Supabase e cartas

A migração supabase/migrations/20261209000000_cards.sql cria public.cards, ativa RLS, restringe o acesso direto e instala o limitador de tentativas. Execute-a no SQL Editor de um projeto novo; no projeto Supabase existente desta homenagem, ela já foi aplicada.

As duas cartas inseridas pela migração são exemplos fictícios. Edite public.cards no Table Editor para personalizar os campos. As respostas e o conteúdo integral das cartas ficam no banco e só são consultados pelas funções de servidor; as mensagens reais não devem ser incluídas em commits.

Campos principais: id, position, name, theme, theme_label, subtitle, card_note, symbol, question, answers, typo_tolerance, letter (JSON com date, heading, paragraphs, signoff e signature) e is_published.

## Mural colaborativo

A página canvas.html oferece um quadro compartilhado com desenho sincronizado em tempo real pelo Supabase Realtime (WebSocket). Não é necessário cadastro: é possível desenhar com caneta, apagar e preencher regiões com o balde. Desfazer e refazer afetam somente as ações feitas naquele dispositivo. Cada dispositivo mantém no máximo três ações no histórico de desfazer; ações anteriores continuam no mural, mas deixam de ser reversíveis por esse botão.

O quadro mantém a mesma proporção 16:10 em todos os dispositivos para evitar que os desenhos sejam espremidos ou esticados. A resolução interna se adapta à tela e é limitada para reduzir o uso de memória em celulares e dispositivos modestos. O preenchimento é processado em blocos para manter a interface responsiva. O banco conserva as 1.000 ações mais recentes.

O nome do cursor é opcional, fica salvo apenas no armazenamento local do navegador e é transmitido temporariamente aos outros participantes enquanto a pessoa está no mural. Nomes e posições dos cursores não são persistidos no banco.

O traço aparece para os outros enquanto ainda está sendo desenhado: a cada 80 ms o navegador envia, pelo canal do Realtime (evento STROKE, só entre navegadores, sem passar pelo banco), os pontos novos. Quem recebe vai desenhando a linha e, quando o traço final chega pelo banco com o mesmo `client_id`, ele assume o lugar do traço ao vivo. Se a pessoa cancela, ou o envio para por mais de 4 segundos, o traço ao vivo some. O que fica salvo continua sendo só o traço final. O cursor de quem está desenhando acompanha a ponta do traço ao vivo.

O botão "Apagar tudo" (com confirmação) esvazia o quadro para todo mundo: `DELETE /api/canvas?all=1` chama a função `clear_canvas()` do banco (migração `20261213000000_canvas_clear.sql`), que apaga as ações e avisa os navegadores com um único broadcast (evento CLEAR). Cada rede pode apagar 3 vezes a cada 10 minutos.

A migração supabase/migrations/20261209000001_shared_canvas.sql cria as tabelas, políticas, funções de limite de escrita e broadcasts. A migração supabase/migrations/20261209000002_canvas_tools.sql adiciona o tipo de ação de preenchimento e a propriedade necessária ao histórico pessoal. Ambas já foram aplicadas ao projeto Supabase desta homenagem; em projetos novos, execute-as depois da migração de cartas e na ordem indicada.

O navegador usa apenas a chave publicável do Supabase. A chave SUPABASE_SERVICE_ROLE_KEY permanece no servidor e é necessária para as funções /api/canvas.

## Endpoints

- GET /api/cards: retorna somente os dados públicos das cartas publicadas.
- POST /api/unlock: verifica a resposta no servidor e devolve a carta quando correta. Limita tentativas a 10 por endereço IP a cada 10 minutos.
- GET /api/canvas: carrega as ações salvas no mural. Com ?after=<id> devolve só as ações mais novas que esse id (usado para se atualizar depois de uma queda de conexão).
- POST /api/canvas: valida e salva um traço ou preenchimento; limita gravações a 30 por endereço IP por minuto.
- DELETE /api/canvas: desfaz uma ação somente quando o identificador do dispositivo corresponde ao dono da ação.

## Arquivos e acessibilidade

- index.html, styles.css, motion.css e script.js: site estático, animações e interação.
- api/cards.js e api/unlock.js: funções do Vercel.
- api/canvas.js: API do mural compartilhado.
- canvas.html e canvas.css: interface do mural (teclado, toque, leitor de tela, modo ampliado).
- canvas.js: lista de ações, desenho, histórico e entrada (mouse, caneta, dedo e teclado).
- canvas-sync.js: rede do mural (fila de envio com nova tentativa, tempo real, recuperação depois de queda).
- canvas-fill.js: balde de tinta, executado em um Web Worker.
- lib/supabase.js: cliente REST do Supabase usado apenas no servidor.
- supabase/migrations/20261209000000_cards.sql: schema e dados fictícios iniciais.
- supabase/migrations/20261209000001_shared_canvas.sql: schema e funções do mural compartilhado.
- supabase/migrations/20261209000002_canvas_tools.sql: suporte aos preenchimentos e histórico individual.

A preferência prefers-reduced-motion reduz as animações. No mural, as setas movem o ponto de desenho, Espaço inicia/finaliza um traço, Enter desenha um ponto ou usa o balde e Esc cancela. O quadro tem foco visível e controles ampliados para toque. As fontes usam alternativas do sistema quando Google Fonts não está disponível.

## Tema Ateliê

O tema `atelier` habilita a identidade visual de desenho e ilustração. A migração `supabase/migrations/20261209000003_atelier_theme.sql` expande a restrição de `public.cards.theme` para aceitar esse tema e já foi aplicada ao projeto Supabase desta homenagem. Em projetos novos, execute-a após a migração de cartas.

## Chat da turma

Na página das cartas há um botão "Chat da turma" no canto. No computador ele abre um painel no canto; no celular o painel ocupa a tela toda (fecha pelo X ou pelo Esc). Qualquer pessoa pode ler e escrever, sem cadastro, e as mensagens aparecem para todos em tempo real pelo Supabase Realtime (WebSocket, canal chat:shared). Se a conexão cai, o chat busca de novo o que perdeu (GET /api/chat?after=<id>) e, sem WebSocket, atualiza a cada 15 segundos.

As mensagens têm até 400 caracteres e o nome tem até 24 (opcional, o mesmo do mural; vazio vira "Alguém da turma"). O texto é sempre exibido como texto, nunca como HTML. Cada rede pode enviar 12 mensagens por minuto. O banco guarda as 500 mais recentes.

A tabela public.chat_messages só é lida e escrita pela API (service_role); o navegador apenas recebe os broadcasts que o próprio banco emite a cada insert ou delete. Não há campo de autor: o aparelho só lembra, localmente, quais mensagens são dele. Para apagar uma mensagem inadequada, apague a linha em public.chat_messages (Table Editor ou SQL): ela some do chat de todo mundo na hora. A migração supabase/migrations/20261212000000_chat.sql já foi aplicada ao projeto desta homenagem.

## Cursores da turma pelo site
Na página das cartas e no mural, quem quiser pode aparecer para os outros: na primeira visita abre uma pergunta "Como você quer aparecer?", com o nome (o mesmo do mural e do chat) e as opções "Aparecer" ou "Só olhar". O botão do canto mostra o nome e quantas pessoas estão online, e serve para mudar de ideia.

- Cada pessoa vê o cursor dos outros com o nome, na mesma página (cartas com cartas, mural com mural). Cursor parado esmaece depois de 3 s e some depois de 30 s.
- A posição vai pelo canal Realtime `site:cursors` (broadcast + presença) e não é salva em lugar nenhum. Nada é enviado quando a pessoa está sozinha, com a aba escondida, no chat, em diálogos ou sobre o quadro do mural (que já tem os cursores dele).
- Portão (pergunta) e carta são páginas pessoais: ninguém vê o cursor ali, e nada é enviado de lá.
- Para cair no mesmo lugar em telas de tamanhos diferentes, o cursor é enviado em relação à parte da página (`data-cursor-anchor`, ou o cartão `data-person-id`) em que está.
- No celular o cursor é o ponto em que o dedo encosta (ao tocar ou rolar). Cada aba tem o seu identificador, então duas abas do mesmo navegador também se enxergam. O botão do canto mostra o estado: conectando, só você aqui, N online ou sem conexão.
- `realtime.js` cria uma única conexão Supabase por aba, usada por chat, mural e cursores.

## Figurinhas do site: notas de manutenção
- `GET /api/decorations` (público) devolve só as posições, com cache curto na borda (20 s). A lista de figurinhas guardadas vem de `GET /api/decorations?editor=1`, só com a sessão do editor e sem cache.
- O editor refaz as imagens apenas quando algo muda nelas; mensagens de chat, cursores e avisos não mexem nas figurinhas.
- A ordem de empilhamento de cada figurinha é a seguinte no mesmo alvo e camada, limitada a 20 (limite da API).
- A API confere se a figurinha, a pessoa e o arquivo no Storage existem antes de salvar.
- Na página inicial, cada figurinha fica presa a uma parte da página (abertura, cartas ou rodapé; coluna `anchor`), com y em % da altura dessa parte. Assim ela acompanha o conteúdo em telas diferentes. Figurinhas antigas sem `anchor` seguem a regra anterior e passam a ter `anchor` na primeira vez que são movidas.
- O editor tem "Apagar figurinha guardada" (apaga o registro, as posições e o arquivo do Storage).
- A oficina reduz fotos para no máximo 2048 px ao abrir, limita a memória do desfazer e tem "PNG leve para o site" (800 px).
- O botão "Sair" do editor encerra a sessão de verdade: o cookie assinado é registrado em `site_editor_revoked_sessions` (apagado depois que expira) e deixa de valer.

## Músicas, sons e decoração por pessoa

- **Música da carta:** no editor (`/editor`), abra "Músicas das cartas", escolha a pessoa e cole links do YouTube. Ao clicar em "Abrir carta", toca uma música sorteada daquela pessoa. O botão de som liga/desliga e pula faixa. Alguns vídeos bloqueiam incorporação; o editor avisa. Tabela: `site_letter_songs`, API: `api/songs.js`.
- **Música em arquivo:** na mesma seção, "Ou enviar arquivo de áudio" (MP3, M4A, AAC, OGG ou WAV, até 30 MB, vários de uma vez). O arquivo fica no bucket `site-music` e toca por um amplificador (ganho 1,8x no computador e 2,4x no celular, com limitador contra estouro), então fica mais alto que o YouTube. Links e arquivos podem se misturar na mesma carta. Remover a última música que usa um arquivo apaga o arquivo do armazenamento.
- **Efeitos sonoros:** sintetizados no navegador em `sound.js` (nada de arquivo de áudio).
- **Decoração:** `decor.js`/`decor.css` desenham elementos em SVG no envelope, na pergunta e na carta. Cada pessoa tem um conjunto em `SETS` (todas as oito cartas). Imagens com direitos autorais entram pelas figurinhas.
