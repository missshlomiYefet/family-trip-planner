-- Planning a trip (issues 9 and 10). Run once, in the Supabase SQL Editor, after 0001.
-- Only the server function may call these, so the limits cannot be skipped from the browser.
begin;

alter table public.trip_runs add column state text;
alter table public.trip_runs add column locked_until timestamptz;

-- Counts a new plan: per user, per user per day, and for everyone per day.
create function public.start_trip(p_user uuid, p_request jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_account public.accounts;
  v_day date := (now() at time zone 'Asia/Jerusalem')::date;
  v_started int;
  v_stale int;
  v_trip uuid;
begin
  select * into v_account from public.accounts where user_id = p_user for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;

  -- A plan left half way is closed and not counted.
  update public.trips t set status = 'failed' where t.user_id = p_user and t.status = 'planning'
    and (select r.updated_at from public.trip_runs r where r.trip_id = t.id) < now() - interval '10 minutes';
  get diagnostics v_stale = row_count;
  if v_stale > 0 then
    update public.accounts set plans_used = greatest(plans_used - v_stale, 0) where user_id = p_user
      returning * into v_account;
  end if;

  if exists (select 1 from public.trips where user_id = p_user and status = 'planning') then
    return jsonb_build_object('error', 'busy');
  end if;
  if v_account.plans_used >= v_account.plan_limit then return jsonb_build_object('error', 'no_plans'); end if;
  if (select count(*) from public.trips where user_id = p_user
      and (created_at at time zone 'Asia/Jerusalem')::date = v_day) >= 4 then
    return jsonb_build_object('error', 'too_many_tries');
  end if;

  insert into public.daily_usage (day) values (v_day) on conflict (day) do nothing;
  select plans_started into v_started from public.daily_usage where day = v_day for update;
  if v_started >= 10 then return jsonb_build_object('error', 'daily_limit'); end if;
  update public.daily_usage set plans_started = plans_started + 1 where day = v_day;
  update public.accounts set plans_used = plans_used + 1 where user_id = p_user;

  insert into public.trips (user_id, destination, start_date, nights, budget_ils, request)
  values (p_user, p_request->>'destination', (p_request->>'startDate')::date,
          (p_request->>'days')::int - 1, (p_request->>'budgetNis')::int, p_request)
  returning id into v_trip;
  insert into public.trip_runs (trip_id) values (v_trip);
  return jsonb_build_object('trip_id', v_trip);
end $$;

-- Locks a plan for one step, so two open tabs cannot pay for the same step twice.
create function public.claim_step(p_user uuid, p_trip uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips;
  v_run public.trip_runs;
begin
  select * into v_trip from public.trips where id = p_trip and user_id = p_user and status = 'planning';
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  update public.trip_runs set locked_until = now() + interval '150 seconds'
    where trip_id = p_trip and (locked_until is null or locked_until < now())
    returning * into v_run;
  if not found then return jsonb_build_object('error', 'busy'); end if;
  return jsonb_build_object('request', v_trip.request, 'state', v_run.state,
                            'ai_calls', v_trip.ai_calls, 'cost_usd', v_trip.cost_usd);
end $$;

-- Saves what a step did. A plan that fails is given back to the user.
create function public.finish_step(p_user uuid, p_trip uuid, p_status text, p_state text, p_cost numeric, p_plan jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.trips set status = p_status, plan = p_plan, ai_calls = ai_calls + 1, cost_usd = cost_usd + p_cost
    where id = p_trip and user_id = p_user and status = 'planning';
  if not found then return; end if;
  update public.trip_runs set state = p_state, locked_until = null, updated_at = now() where trip_id = p_trip;
  insert into public.daily_usage (day, cost_usd) values ((now() at time zone 'Asia/Jerusalem')::date, p_cost)
    on conflict (day) do update set cost_usd = public.daily_usage.cost_usd + excluded.cost_usd;
  if p_status = 'failed' then
    update public.accounts set plans_used = greatest(plans_used - 1, 0) where user_id = p_user;
  end if;
end $$;

revoke all on function public.start_trip(uuid, jsonb), public.claim_step(uuid, uuid),
  public.finish_step(uuid, uuid, text, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.start_trip(uuid, jsonb), public.claim_step(uuid, uuid),
  public.finish_step(uuid, uuid, text, text, numeric, jsonb) to service_role;

commit;
