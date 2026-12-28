-- Isolated exam-authoring batch workflow (safe additive migration)
-- Existing tests, questions, attempts, responses and applicant links are untouched.

create schema if not exists exam_authoring;

create table if not exists exam_authoring.model_batches (
  batch_id uuid primary key default gen_random_uuid(),
  specialty_id uuid not null references public.exam_specialties(id) on delete restrict,
  qualification_level_id smallint not null references public.exam_qualification_levels(id) on delete restrict,
  model_number smallint not null check (model_number between 1 and 6),
  revision_no integer not null default 1 check (revision_no >= 1),
  status text not null default 'draft'
    check (status in ('draft','ai_review','human_review','approved','published','rejected')),
  expected_question_count smallint not null default 50 check (expected_question_count = 50),
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz,
  published_at timestamptz,
  unique (specialty_id, qualification_level_id, model_number, revision_no)
);

create table if not exists exam_authoring.model_batch_questions (
  question_id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references exam_authoring.model_batches(batch_id) on delete restrict,
  question_order smallint not null check (question_order between 1 and 50),
  question_text text not null check (length(btrim(question_text)) >= 20),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  correct_answer text not null check (length(btrim(correct_answer)) > 0),
  explanation text not null check (length(btrim(explanation)) >= 10),
  difficulty_level text not null check (difficulty_level in ('easy','medium','hard')),
  time_limit_seconds integer not null default 45 check (time_limit_seconds between 30 and 900),
  source_reference text,
  review_status text not null default 'draft'
    check (review_status in ('draft','ai_review','human_review','approved','rejected')),
  normalized_question_hash text not null unique,
  created_at timestamptz not null default now(),
  unique (batch_id, question_order)
);

create index if not exists model_batches_status_idx on exam_authoring.model_batches(status);
create index if not exists model_batches_specialty_qualification_idx on exam_authoring.model_batches(specialty_id,qualification_level_id);
create index if not exists model_batch_questions_batch_idx on exam_authoring.model_batch_questions(batch_id,question_order);

create or replace function exam_authoring.guard_model_batch_transition()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, exam_authoring, public
as $$
declare
  v_count integer;
  v_eligible boolean;
  v_old_status text := case when tg_op = 'INSERT' then 'draft' else old.status end;
begin
  if new.status is distinct from v_old_status and new.status in ('ai_review','human_review','approved','published') then
    select exists (
      select 1 from public.exam_specialty_qualification_eligibility e
      where e.specialty_id = new.specialty_id
        and e.qualification_level_id = new.qualification_level_id
        and e.is_active = true
    ) into v_eligible;
    if not v_eligible then
      raise exception 'Cannot advance batch: specialty/qualification eligibility is not active';
    end if;

    select count(*) into v_count
    from exam_authoring.model_batch_questions q
    where q.batch_id = new.batch_id;
    if v_count <> 50 then
      raise exception 'Cannot advance batch: exactly 50 questions are required; found %', v_count;
    end if;

    if exists (
      select 1 from exam_authoring.model_batch_questions q
      where q.batch_id = new.batch_id
        and (q.review_status not in ('ai_review','human_review','approved')
             or jsonb_typeof(q.options) <> 'array'
             or jsonb_array_length(q.options) <> 4
             or not exists (
               select 1 from jsonb_array_elements(q.options) opt
               where trim(both '"' from opt::text) = q.correct_answer
             ))
    ) then
      raise exception 'Cannot advance batch: question review, options, or answer-key validation failed';
    end if;
  end if;

  new.updated_at = now();
  if new.status = 'approved' and v_old_status <> 'approved' then new.approved_at = now(); end if;
  if new.status = 'published' and v_old_status <> 'published' then new.published_at = now(); end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_model_batch_transition on exam_authoring.model_batches;
create trigger trg_guard_model_batch_transition
before insert or update of status on exam_authoring.model_batches
for each row execute function exam_authoring.guard_model_batch_transition();

alter table exam_authoring.model_batches enable row level security;
alter table exam_authoring.model_batch_questions enable row level security;
revoke all on exam_authoring.model_batches from public, anon, authenticated;
revoke all on exam_authoring.model_batch_questions from public, anon, authenticated;
revoke all on function exam_authoring.guard_model_batch_transition() from public, anon, authenticated;

-- Seed only currently active eligibility pairs: 6 draft model shells per pair.
insert into exam_authoring.model_batches
  (specialty_id, qualification_level_id, model_number, revision_no, status, expected_question_count, source_note)
select e.specialty_id, e.qualification_level_id, n.model_number, 1, 'draft', 50,
       'Initial isolated authoring shell; content pending specialist review.'
from public.exam_specialty_qualification_eligibility e
cross join generate_series(1,6) as n(model_number)
join public.exam_specialties s on s.id=e.specialty_id and s.is_active=true
join public.exam_qualification_levels q on q.id=e.qualification_level_id and q.is_active=true
where e.is_active=true
on conflict (specialty_id, qualification_level_id, model_number, revision_no) do nothing;

-- Admin-only read API. The underlying schema remains inaccessible to browser roles.
create or replace function public.admin_list_exam_authoring_batches()
returns table (
  batch_id uuid,
  specialty_code text,
  specialty_name_ar text,
  qualification_code text,
  qualification_name_ar text,
  qualification_rank smallint,
  model_number smallint,
  status text,
  question_count bigint,
  expected_question_count smallint,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, exam_authoring
as $$
begin
  if coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return query
  select b.batch_id,s.code,s.name_ar,q.code,q.name_ar,q.rank,b.model_number,b.status,
         count(mq.question_id),b.expected_question_count,b.created_at
  from exam_authoring.model_batches b
  join public.exam_specialties s on s.id=b.specialty_id
  join public.exam_qualification_levels q on q.id=b.qualification_level_id
  left join exam_authoring.model_batch_questions mq on mq.batch_id=b.batch_id
  group by b.batch_id,s.code,s.name_ar,q.code,q.name_ar,q.rank,b.model_number,b.status,b.expected_question_count,b.created_at
  order by s.name_ar,q.rank,b.model_number;
end;
$$;
revoke all on function public.admin_list_exam_authoring_batches() from public, anon;
grant execute on function public.admin_list_exam_authoring_batches() to authenticated;
