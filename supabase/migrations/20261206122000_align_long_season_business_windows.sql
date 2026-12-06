begin;
set local lock_timeout = '1s';
set local statement_timeout = '8s';

-- Preserve each seasonal amount, with the rounding remainder on the last week.
create function private.season_weekly_installment(p_total numeric, p_week integer, p_game_year integer)
returns numeric language sql immutable strict set search_path = '' as $$
  select case when p_week = weeks then p_total - round(p_total / weeks, 2) * (weeks - 1)
    else round(p_total / weeks, 2) end
  from (select private.game_season_day_count(p_game_year) / 7 as weeks) schedule;
$$;
revoke all on function private.season_weekly_installment(numeric,integer,integer) from public, anon, authenticated;

alter table public.team_finance_alerts
  drop constraint team_finance_alerts_checkpoint_allowed,
  drop constraint team_finance_alerts_resolved_checkpoint_allowed,
  add constraint team_finance_alerts_checkpoint_allowed check (checkpoint_day_number in (7,14,21,28,35)) not valid,
  add constraint team_finance_alerts_resolved_checkpoint_allowed check (resolved_checkpoint_day_number in (7,14,21,28,35)) not valid;

alter table public.national_federation_hosting_decisions
  drop constraint national_federation_hosting_decisions_jury_day_number_check,
  add constraint national_federation_hosting_decisions_jury_day_number_check check (jury_day_number in (21,28)) not valid;

-- Patch exact reviewed semantic anchors. Leave unrelated trigger logic and grants intact.
do $patches$
declare
  patch record;
  v_signature regprocedure;
  v_definition text;
  v_definitions jsonb := '{}'::jsonb;
begin
  for patch in select * from (values
    ($s7$public.sync_rider_salary_installments(uuid)$s7$, $s7$season.game_year * 28$s7$, $s7$private.game_season_day_base(season.game_year)$s7$, 1),
    ($s7$public.sync_rider_salary_installments(uuid)$s7$, $s7$v_team_season.salary_game_year * 28$s7$, $s7$private.game_season_day_base(v_team_season.salary_game_year)$s7$, 1),
    ($s7$public.sync_rider_salary_installments(uuid)$s7$, $s7$for v_installment in 1..4 loop$s7$, $s7$for v_installment in 1..(private.game_season_day_count(v_team_season.salary_game_year) / 7) loop$s7$, 1),
    ($s7$public.sync_rider_salary_installments(uuid)$s7$, $s7$case
          when v_installment < 4 then -round(v_amount / 4, 2)
          else -(v_amount - round(v_amount / 4, 2) * 3)
        end$s7$, $s7$-private.season_weekly_installment(v_amount, v_installment, v_team_season.salary_game_year)$s7$, 1),
    ($s7$public.sync_rider_salary_installments(uuid)$s7$, $s7$|| v_installment || '/4'$s7$, $s7$|| v_installment || '/' || (private.game_season_day_count(v_team_season.salary_game_year) / 7)$s7$, 1),
    ($s7$public.sync_staff_salary_installments(uuid)$s7$, $s7$  v_regular_installment numeric(14, 2);
$s7$, $s7$$s7$, 1),
    ($s7$public.sync_staff_salary_installments(uuid)$s7$, $s7$  v_regular_installment := round(v_contract.salary_per_season / 4, 2);

$s7$, $s7$$s7$, 1),
    ($s7$public.sync_staff_salary_installments(uuid)$s7$, $s7$select team_season.*$s7$, $s7$select team_season.*, season.game_year as salary_game_year$s7$, 1),
    ($s7$public.sync_staff_salary_installments(uuid)$s7$, $s7$for v_installment in 1..4 loop
      v_amount := case
        when v_installment < 4 then v_regular_installment
        else v_contract.salary_per_season - v_regular_installment * 3
      end;$s7$, $s7$for v_installment in 1..(private.game_season_day_count(v_team_season.salary_game_year) / 7) loop
      v_amount := private.season_weekly_installment(v_contract.salary_per_season, v_installment, v_team_season.salary_game_year);$s7$, 1),
    ($s7$public.sync_staff_salary_installments(uuid)$s7$, $s7$|| v_installment || '/4'$s7$, $s7$|| v_installment || '/' || (private.game_season_day_count(v_team_season.salary_game_year) / 7)$s7$, 1),
    ($s7$public.sync_sponsor_installments(uuid)$s7$, $s7$      team_season.*,
$s7$, $s7$      team_season.*, season.game_year as sponsor_game_year,
$s7$, 1),
    ($s7$public.sync_sponsor_installments(uuid)$s7$, $s7$for v_installment in 1..4 loop$s7$, $s7$for v_installment in 1..(private.game_season_day_count(v_team_season.sponsor_game_year) / 7) loop$s7$, 1),
    ($s7$public.sync_sponsor_installments(uuid)$s7$, $s7$case when v_installment < 4 then round(v_budget / 4, 2)
          else v_budget - round(v_budget / 4, 2) * 3 end$s7$, $s7$private.season_weekly_installment(v_budget, v_installment, v_team_season.sponsor_game_year)$s7$, 1),
    ($s7$public.sync_sponsor_installments(uuid)$s7$, $s7$|| v_installment || '/4'$s7$, $s7$|| v_installment || '/' || (private.game_season_day_count(v_team_season.sponsor_game_year) / 7)$s7$, 1),
    ($s7$public.rollover_game_season(uuid,boolean)$s7$, $s7$case when installment.number < 4
      then -round(academy.tuition_per_season / 4, 2)
      else -(academy.tuition_per_season - round(academy.tuition_per_season / 4, 2) * 3)
    end$s7$, $s7$-private.season_weekly_installment(academy.tuition_per_season, installment.number, v_target.game_year)$s7$, 1),
    ($s7$public.rollover_game_season(uuid,boolean)$s7$, $s7$cross join (values (1, 7), (2, 14), (3, 21), (4, 28))
    as installment(number, day_number)$s7$, $s7$cross join lateral (select week as number, week * 7 as day_number
    from generate_series(1, (private.game_season_day_count(v_target.game_year) / 7)) week) as installment$s7$, 1),
    ($s7$private.guard_retroactive_salary_installment()$s7$, $s7$  v_season_starts_on date;$s7$, $s7$  v_season_starts_on date;
  v_game_year integer;$s7$, 1),
    ($s7$private.guard_retroactive_salary_installment()$s7$, $s7$    season.starts_on
  into v_finance_start_day, v_season_starts_on$s7$, $s7$    season.starts_on, season.game_year
  into v_finance_start_day, v_season_starts_on, v_game_year$s7$, 1),
    ($s7$private.guard_retroactive_salary_installment()$s7$, $s7$      28,$s7$, $s7$      private.game_season_day_count(v_game_year),$s7$, 1),
    ($s7$public.settle_team_season_finances(uuid,integer)$s7$, $s7$least(28, greatest(1, coalesce(p_through_day_number, season.current_day_number))) as current_day_number,$s7$, $s7$least(private.game_season_day_count(season.game_year), greatest(1, coalesce(p_through_day_number, season.current_day_number))) as current_day_number,
    season.game_year,$s7$, 1),
    ($s7$public.settle_team_season_finances(uuid,integer)$s7$, $s7$foreach v_checkpoint in array array[7, 14, 21, 28]$s7$, $s7$for v_checkpoint in select generate_series(7, private.game_season_day_count(v_context.game_year), 7)$s7$, 1),
    ($s7$private.set_initial_career_finance_start()$s7$, $s7$least(28, coalesce(season.current_day_number, 1))$s7$, $s7$least(private.game_season_day_count(season.game_year), coalesce(season.current_day_number, 1))$s7$, 1),
    ($s7$private.settle_sponsor_main_objective()$s7$, $s7$least(28, coalesce(season.current_day_number, 1))$s7$, $s7$least(private.game_season_day_count(season.game_year), coalesce(season.current_day_number, 1))$s7$, 1),
    ($s7$private.settle_secondary_sponsor_objective()$s7$, $s7$least(28, coalesce(current_day_number, 1))$s7$, $s7$least(private.game_season_day_count(game_year), coalesce(current_day_number, 1))$s7$, 1),
    ($s7$private.replace_secondary_sponsor_offers_uncapped(uuid,uuid,uuid,jsonb,integer)$s7$, $s7$coalesce(v_active.current_day_number,0)<21$s7$, $s7$coalesce(v_active.current_day_number,0)<(private.game_season_day_count(v_active.game_year) - 7)$s7$, 1),
    ($s7$private.sign_secondary_sponsor_offer_uncapped(uuid)$s7$, $s7$coalesce(v_active.current_day_number,0)<21$s7$, $s7$coalesce(v_active.current_day_number,0)<(private.game_season_day_count(v_active.game_year) - 7)$s7$, 1),
    ($s7$private.sign_secondary_sponsor_offer_uncapped(uuid)$s7$, $s7$'La négociation du sponsor secondaire ouvre au jour 21.'$s7$, $s7$'La négociation du sponsor secondaire ouvre au jour %.', (private.game_season_day_count(v_active.game_year) - 7)$s7$, 1),
    ($s7$public.ensure_continuing_sponsor_offer(uuid,uuid,numeric,numeric)$s7$, $s7$coalesce(v_active_season.current_day_number, 0) < 21$s7$, $s7$coalesce(v_active_season.current_day_number, 0) < (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.ensure_continuing_sponsor_offer(uuid,uuid,numeric,numeric)$s7$, $s7$'La préparation du sponsor de la saison suivante ouvre au jour 21.'$s7$, $s7$'La préparation du sponsor de la saison suivante ouvre au jour %.', (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.get_current_sponsoring_alerts()$s7$, $s7$coalesce(v_active_season.current_day_number, 0) >= 21$s7$, $s7$coalesce(v_active_season.current_day_number, 0) >= (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 3),
    ($s7$public.negotiate_continuing_sponsor_objectives(uuid,uuid,text,numeric,numeric)$s7$, $s7$coalesce(v_active_season.current_day_number, 0) < 21$s7$, $s7$coalesce(v_active_season.current_day_number, 0) < (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.negotiate_continuing_sponsor_objectives(uuid,uuid,text,numeric,numeric)$s7$, $s7$'La renégociation annuelle ouvre au jour 21.'$s7$, $s7$'La renégociation annuelle ouvre au jour %.', (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.negotiate_sponsor_offer(uuid,uuid,text,numeric,numeric)$s7$, $s7$v_active_season.current_day_number < 21$s7$, $s7$v_active_season.current_day_number < (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.negotiate_sponsor_offer(uuid,uuid,text,numeric,numeric)$s7$, $s7$'La négociation des offres ouvre au jour 21.'$s7$, $s7$'La négociation des offres ouvre au jour %.', (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.select_next_season_sponsor_jersey(uuid,text,text)$s7$, $s7$coalesce(v_active_season.current_day_number, 0) < 21$s7$, $s7$coalesce(v_active_season.current_day_number, 0) < (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.select_next_season_sponsor_jersey(uuid,text,text)$s7$, $s7$'Le maillot de la saison suivante ne peut être choisi qu’à partir du jour 21.'$s7$, $s7$'Le maillot de la saison suivante ne peut être choisi qu’à partir du jour %.', (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.sign_sponsor_offer_before_s4_reputation(uuid)$s7$, $s7$v_active_season.current_day_number < 21$s7$, $s7$v_active_season.current_day_number < (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.sign_sponsor_offer_before_s4_reputation(uuid)$s7$, $s7$'Les trois offres sponsor de la saison suivante ouvrent au jour 21.'$s7$, $s7$'Les trois offres sponsor de la saison suivante ouvrent au jour %.', (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.validate_sponsor_jersey(uuid,text,text)$s7$, $s7$v_active_season.current_day_number < 21$s7$, $s7$v_active_season.current_day_number < (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.validate_sponsor_jersey(uuid,text,text)$s7$, $s7$'Le maillot de la saison suivante ne peut être choisi qu’à partir du jour 21.'$s7$, $s7$'Le maillot de la saison suivante ne peut être choisi qu’à partir du jour %.', (private.game_season_day_count(v_active_season.game_year) - 7)$s7$, 1),
    ($s7$public.sign_sponsor_offer_before_s4_reputation(uuid)$s7$, $s7$v_active_season.current_day_number not between 1 and 28$s7$, $s7$v_active_season.current_day_number not between 1 and private.game_season_day_count(v_active_season.game_year)$s7$, 1),
    ($s7$private.season_awards_ready(uuid)$s7$, $s7$season.current_day_number = 28$s7$, $s7$season.current_day_number = private.game_season_day_count(season.game_year)$s7$, 1),
    ($s7$private.create_season_awards_before_season_five_distinctions(uuid)$s7$, $s7$coalesce(contract.joined_day_number, 1) <= 28$s7$, $s7$coalesce(contract.joined_day_number, 1) <= private.game_season_day_count(v_game_year)$s7$, 1),
    ($s7$private.create_season_poupou_award(uuid)$s7$, $s7$coalesce(contract.joined_day_number, 1) <= 28$s7$, $s7$coalesce(contract.joined_day_number, 1) <= private.game_season_day_count(award_season.game_year)$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$coalesce(v_season.current_day_number, 1) >= 21$s7$, $s7$coalesce(v_season.current_day_number, 1) >= (private.game_season_day_count(v_season.game_year) - 7)$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$coalesce(v_season.current_day_number, 1) <= 24$s7$, $s7$coalesce(v_season.current_day_number, 1) <= (private.game_season_day_count(v_season.game_year) - 4)$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$coalesce(v_season.current_day_number, 1) >= 25$s7$, $s7$coalesce(v_season.current_day_number, 1) >= (private.game_season_day_count(v_season.game_year) - 3)$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$      21,
      'governance',$s7$, $s7$      (private.game_season_day_count(v_season.game_year) - 7),
      'governance',$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$        25,
        'governance',$s7$, $s7$        (private.game_season_day_count(v_season.game_year) - 3),
        'governance',$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$'Les équipes affiliées peuvent présenter leur candidat jusqu’à J24 pour le mandat S%s–S%s.',$s7$, $s7$'Les équipes affiliées peuvent présenter leur candidat jusqu’à J%s pour le mandat S%s–S%s.',
        (private.game_season_day_count(v_season.game_year) - 4),$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$'Les candidatures à la présidence sont ouvertes jusqu’à J24.'$s7$, $s7$format('Les candidatures à la présidence sont ouvertes jusqu’à J%s.', (private.game_season_day_count(v_season.game_year) - 4))$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$'Votre équipe fait partie du corps électoral. Vous pouvez présenter une candidature pour le mandat S%s–S%s jusqu’à J24.',
        election.term_start_game_year,
        election.term_end_game_year$s7$, $s7$'Votre équipe fait partie du corps électoral. Vous pouvez présenter une candidature pour le mandat S%s–S%s jusqu’à J%s.',
        election.term_start_game_year,
        election.term_end_game_year,
        (private.game_season_day_count(v_season.game_year) - 4)$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$'Chaque équipe affiliée dispose d’une voix jusqu’à la fin de J28.'$s7$, $s7$format('Chaque équipe affiliée dispose d’une voix jusqu’à la fin de J%s.', private.game_season_day_count(v_season.game_year))$s7$, 1),
    ($s7$public.settle_due_federation_elections()$s7$, $s7$'Votre équipe peut voter jusqu’à la fin de J28.'$s7$, $s7$format('Votre équipe peut voter jusqu’à la fin de J%s.', private.game_season_day_count(v_season.game_year))$s7$, 1),
    ($s7$public.submit_national_federation_candidacy(text,text)$s7$, $s7$coalesce(v_season.current_day_number, 1) between 21 and 24$s7$, $s7$coalesce(v_season.current_day_number, 1) between (private.game_season_day_count(v_season.game_year) - 7) and (private.game_season_day_count(v_season.game_year) - 4)$s7$, 1),
    ($s7$public.vote_national_federation_president(text,uuid)$s7$, $s7$coalesce(v_season.current_day_number, 1) between 25 and 28$s7$, $s7$coalesce(v_season.current_day_number, 1) between (private.game_season_day_count(v_season.game_year) - 3) and private.game_season_day_count(v_season.game_year)$s7$, 1),
    ($s7$private.get_dashboard_federation_vote_reminder(uuid,uuid)$s7$, $s7$season.current_day_number between 25 and 28$s7$, $s7$season.current_day_number between (private.game_season_day_count(season.game_year) - 3) and private.game_season_day_count(season.game_year)$s7$, 1),
    ($s7$private.settle_due_national_federation_hosting_candidacies()$s7$, $s7$season.current_day_number >= 21$s7$, $s7$season.current_day_number >= (private.game_season_day_count(season.game_year) - 7)$s7$, 1),
    ($s7$private.settle_due_national_federation_hosting_candidacies()$s7$, $s7$day.season_id = season.id and day.day_number = 21$s7$, $s7$day.season_id = season.id and day.day_number = (private.game_season_day_count(season.game_year) - 7)$s7$, 1),
    ($s7$private.settle_due_national_federation_hosting_candidacies()$s7$, $s7$v_season.current_day_number < 21$s7$, $s7$v_season.current_day_number < (private.game_season_day_count(v_season.game_year) - 7)$s7$, 1),
    ($s7$private.settle_due_national_federation_hosting_candidacies()$s7$, $s7$day.season_id = v_season.id and day.day_number = 21$s7$, $s7$day.season_id = v_season.id and day.day_number = (private.game_season_day_count(v_season.game_year) - 7)$s7$, 1),
    ($s7$private.record_due_federation_hosting_decisions()$s7$, $s7$v_active.current_day_number >= 21$s7$, $s7$v_active.current_day_number >= (private.game_season_day_count(v_active.game_year) - 7)$s7$, 1),
    ($s7$private.record_due_federation_hosting_decisions()$s7$, $s7$day.season_id = v_active.id and day.day_number = 21$s7$, $s7$day.season_id = v_active.id and day.day_number = (private.game_season_day_count(v_active.game_year) - 7)$s7$, 1),
    ($s7$private.record_due_federation_hosting_decisions()$s7$, $s7$v_context.source_season_id, 21, coalesce(award.selected_at, now()),$s7$, $s7$v_context.source_season_id, (private.game_season_day_count(v_context.target_game_year - 1) - 7), coalesce(award.selected_at, now()),$s7$, 1),
    ($s7$private.get_team_financial_director_projection(uuid)$s7$, $s7$s.current_day_number, c.signed_at, m.id as member_id,$s7$, $s7$s.current_day_number, s.game_year, c.signed_at, m.id as member_id,$s7$, 1),
    ($s7$private.get_team_financial_director_projection(uuid)$s7$, $s7$tx.day_number between 1 and 28$s7$, $s7$tx.day_number between 1 and private.game_season_day_count(df.game_year)$s7$, 1),
    ($s7$private.get_team_financial_director_projection(uuid)$s7$, $s7$tx.day_number in (7, 14, 21, 28)$s7$, $s7$tx.day_number % 7 = 0 and tx.day_number between 7 and private.game_season_day_count(df.game_year)$s7$, 2),
    ($s7$private.get_team_financial_director_projection(uuid)$s7$, $s7$d.day_number between 1 and 28$s7$, $s7$d.day_number between 1 and private.game_season_day_count(df.game_year)$s7$, 1),
    ($s7$private.get_team_financial_morale_due_credits(uuid)$s7$, $s7$s.current_day_number, c.signed_at, m.id as member_id,$s7$, $s7$s.current_day_number, s.game_year, c.signed_at, m.id as member_id,$s7$, 1),
    ($s7$private.get_team_financial_morale_due_credits(uuid)$s7$, $s7$tx.day_number between 1 and 28$s7$, $s7$tx.day_number between 1 and private.game_season_day_count(df.game_year)$s7$, 1),
    ($s7$private.get_team_financial_morale_due_credits(uuid)$s7$, $s7$tx.day_number in (7, 14, 21, 28)$s7$, $s7$tx.day_number % 7 = 0 and tx.day_number between 7 and private.game_season_day_count(df.game_year)$s7$, 2),
    ($s7$private.get_team_financial_morale_due_credits(uuid)$s7$, $s7$d.day_number between 1 and 28$s7$, $s7$d.day_number between 1 and private.game_season_day_count(df.game_year)$s7$, 1),
    ($s7$public.get_current_dashboard_assistant_summary()$s7$, $s7$where context.current_day_number >= 21$s7$, $s7$where context.current_day_number >= (private.game_season_day_count(context.game_year) - 7)$s7$, 1),
    ($s7$public.get_current_dashboard_assistant_summary()$s7$, $s7$least(28, context.current_day_number + 1)$s7$, $s7$least(private.game_season_day_count(context.game_year), context.current_day_number + 1)$s7$, 1),
    ($s7$public.get_current_dashboard_assistant_summary()$s7$, $s7$context.current_day_number + 2 <= 28$s7$, $s7$context.current_day_number + 2 <= private.game_season_day_count(context.game_year)$s7$, 1),
    ($s7$public.toggle_gazette_article_reaction(text,text,uuid,text)$s7$, $s7$  v_edition_day integer;$s7$, $s7$  v_edition_day integer;
  v_edition_game_year integer;$s7$, 1),
    ($s7$public.toggle_gazette_article_reaction(text,text,uuid,text)$s7$, $s7$select edition.content, season_day.day_number into v_edition_content, v_edition_day$s7$, $s7$select edition.content, season_day.day_number, edition_season.game_year into v_edition_content, v_edition_day, v_edition_game_year$s7$, 1),
    ($s7$public.toggle_gazette_article_reaction(text,text,uuid,text)$s7$, $s7$join public.season_days as season_day on season_day.id = edition.season_day_id$s7$, $s7$join public.season_days as season_day on season_day.id = edition.season_day_id
    join public.seasons as edition_season on edition_season.id = season_day.season_id$s7$, 1),
    ($s7$public.toggle_gazette_article_reaction(text,text,uuid,text)$s7$, $s7$when 'france' then v_edition_day between 9 and 15$s7$, $s7$when 'france' then case when v_edition_game_year >= 7 then v_edition_day between 11 and 16 else v_edition_day between 9 and 15 end$s7$, 1),
    ($s7$public.toggle_gazette_article_reaction(text,text,uuid,text)$s7$, $s7$when 'spain' then v_edition_day between 17 and 22$s7$, $s7$when 'spain' then case when v_edition_game_year >= 7 then v_edition_day between 27 and 32 else v_edition_day between 17 and 22 end$s7$, 1)
  ) as patches(signature, old_text, new_text, expected) loop
    v_definition := v_definitions ->> patch.signature;
    if v_definition is null then
      v_signature := pg_catalog.to_regprocedure(patch.signature);
      if v_signature is null then raise exception 'S7 business windows: missing %', patch.signature; end if;
      v_definition := replace(pg_catalog.pg_get_functiondef(v_signature), chr(13), '');
    end if;
    if cardinality(string_to_array(v_definition, patch.old_text)) - 1 <> patch.expected then
      raise exception 'S7 business windows: unexpected definition for %', patch.signature;
    end if;
    v_definitions := jsonb_set(v_definitions, array[patch.signature],
      to_jsonb(replace(v_definition, patch.old_text, patch.new_text)));
  end loop;

  -- Compile a complete function after all of its dependent edits are in place.
  for v_definition in select value from jsonb_each_text(v_definitions) order by key loop
    execute v_definition;
  end loop;
end;
$patches$;

notify pgrst, 'reload schema';
commit;
