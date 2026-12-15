-- Novas âncoras: a figurinha da página inicial fica presa a um elemento (texto, desenho, cartas, rodapé).
alter table public.site_sticker_placements
  drop constraint if exists site_sticker_placements_anchor_check;
alter table public.site_sticker_placements
  add constraint site_sticker_placements_anchor_check
  check (anchor is null or anchor in ('hero', 'roster', 'footer', 'hero-copy', 'hero-art', 'heading', 'grid', 'foot'));
