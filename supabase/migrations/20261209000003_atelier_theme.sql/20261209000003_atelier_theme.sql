alter table public.cards drop constraint if exists cards_theme_check;
alter table public.cards add constraint cards_theme_check check (theme in ('cosmos', 'arcade', 'atelier'));
