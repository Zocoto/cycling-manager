begin;
set local lock_timeout = '500ms';
set local statement_timeout = '5s';

-- These routines perform shared game maintenance. Player-facing SQL wrappers
-- keep their existing permissions and can still call them as their owner.
revoke execute on function
  public.get_daily_reward_training_multiplier(uuid,uuid),
  public.settle_due_daily_nutrition_recovery(),
  public.settle_due_equipment_rnd_projects(),
  public.settle_due_rider_performance_preparations()
from public, anon, authenticated;

grant execute on function
  public.get_daily_reward_training_multiplier(uuid,uuid),
  public.settle_due_daily_nutrition_recovery(),
  public.settle_due_equipment_rnd_projects(),
  public.settle_due_rider_performance_preparations()
to service_role;

-- The native PUBLIC execute grant is global. A schema-scoped default revoke
-- cannot override it. This changes only future functions created by the
-- migration role, leaving existing functions and explicit grants intact.
alter default privileges revoke execute on functions from public;

notify pgrst, 'reload schema';
commit;
