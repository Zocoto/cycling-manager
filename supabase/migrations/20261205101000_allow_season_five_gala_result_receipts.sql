begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- Keep the existing results and consumable provenance for both editions.
alter table public.season_gala_result_imports
  drop constraint season_gala_result_imports_event_key_check,
  add constraint season_gala_result_imports_event_key_check check (event_key in (
    'world-tour:mountain', 'world-tour:hills', 'world-tour:cobbles',
    'continental:mountain', 'continental:hills', 'continental:sprint',
    'pt-zoncolan', 'pt-liege', 'pt-hamburg', 'ct-alpe', 'ct-fleche', 'ct-flanders'
  )) not valid;

commit;
