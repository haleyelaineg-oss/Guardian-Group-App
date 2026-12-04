begin;

create table public.training_survey_responses (
  id uuid primary key,
  submitted_at timestamptz not null default now(),
  training text not null check (training in ('ehap', 'aerial-rescue', 'first-aid-cpr-aed', 'leadership', 'other')),
  involvement text not null check (involvement in ('attended', 'organized', 'both')),
  relevance text not null check (relevance in ('1', '2', '3', '4', '5', 'not-enough-info')),
  most_useful text check (char_length(most_useful) <= 2000),
  improvement text check (char_length(improvement) <= 2000),
  testimonial text check (char_length(testimonial) <= 2000),
  publication_permission text not null default 'private'
    check (publication_permission in ('private', 'anonymous', 'attributed')),
  attribution text check (char_length(attribution) <= 200),
  consent_wording text check (char_length(consent_wording) <= 300),
  constraint training_survey_consent_consistent check (
    (
      publication_permission = 'private'
      and consent_wording is null
    ) or (
      publication_permission in ('anonymous', 'attributed')
      and nullif(btrim(testimonial), '') is not null
      and nullif(btrim(consent_wording), '') is not null
    )
  ),
  constraint training_survey_attribution_consistent check (
    (publication_permission = 'attributed' and nullif(btrim(attribution), '') is not null)
    or (publication_permission <> 'attributed' and attribution is null)
  )
);

create index training_survey_responses_newest
  on public.training_survey_responses (submitted_at desc, id desc);

alter table public.training_survey_responses enable row level security;
revoke all on public.training_survey_responses from public, anon, authenticated, service_role;
grant select on public.training_survey_responses to authenticated;
grant select, insert on public.training_survey_responses to service_role;

create policy training_survey_staff_read on public.training_survey_responses
  for select to authenticated using ((select public.is_staff()));

-- Rate-limit data lives outside the Data API. Keys rotate each window and
-- are never stored with responses. No raw network address is written.
create schema training_feedback_private;
revoke all on schema training_feedback_private from public, anon, authenticated;
grant usage on schema training_feedback_private to service_role;

create table training_feedback_private.rate_windows (
  window_number bigint not null,
  address_key text not null,
  submissions integer not null,
  primary key (window_number, address_key)
);
alter table training_feedback_private.rate_windows enable row level security;
revoke all on training_feedback_private.rate_windows from public, anon, authenticated, service_role;
grant select, insert, update, delete on training_feedback_private.rate_windows to service_role;

create function public.submit_training_survey_response(response jsonb, rate_key text, rate_bucket bigint)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  submission_id uuid := (response ->> 'id')::uuid;
begin
  -- Serialize retries of a single submission across function instances.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(submission_id::text, 0));
  if exists (select 1 from public.training_survey_responses where id = submission_id) then
    return 'saved';
  end if;

  insert into training_feedback_private.rate_windows as windows (window_number, address_key, submissions)
    values (rate_bucket, rate_key, 1)
    on conflict (window_number, address_key) do update
      set submissions = windows.submissions + 1
      where windows.submissions < 40;
  if not found then
    return 'rate_limited';
  end if;

  insert into public.training_survey_responses (
    id, training, involvement, relevance, most_useful, improvement,
    testimonial, publication_permission, attribution, consent_wording
  ) values (
    submission_id, response ->> 'training', response ->> 'involvement', response ->> 'relevance',
    response ->> 'most_useful', response ->> 'improvement', response ->> 'testimonial',
    coalesce(response ->> 'publication_permission', 'private'), response ->> 'attribution',
    response ->> 'consent_wording'
  );

  delete from training_feedback_private.rate_windows where window_number < rate_bucket - 1;
  return 'saved';
end;
$$;

revoke all on function public.submit_training_survey_response(jsonb, text, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_training_survey_response(jsonb, text, bigint) to service_role;

commit;
