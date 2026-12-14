-- Figurinhas da página inicial presas a uma parte da página (abertura, cartas ou rodapé),
-- para acompanharem o conteúdo em telas de tamanhos diferentes. Nulo = posição antiga.
alter table public.site_sticker_placements
  add column if not exists anchor text
  check (anchor is null or anchor in ('hero', 'roster', 'footer'));

alter table public.site_sticker_placements
  drop constraint if exists site_sticker_anchor_home_only;
alter table public.site_sticker_placements
  add constraint site_sticker_anchor_home_only check (anchor is null or target_type = 'home');
