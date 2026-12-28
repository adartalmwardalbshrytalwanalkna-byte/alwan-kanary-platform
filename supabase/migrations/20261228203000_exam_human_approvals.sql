-- Human approval workflow for isolated AI-authored exam batches.
-- A manager's explicit decision is recorded; AI output alone is never marked human-approved.

create table if not exists exam_authoring.human_approval_audit (
  audit_id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references exam_authoring.model_batches(batch_id) on delete restrict,
  reviewed_by uuid not null,
  decision text not null check (decision in ('approved','rejected')),
  note text not null check (length(btrim(note)) >= 5),
  question_count integer not null,
  created_at timestamptz not null default now()
);

alter table exam_authoring.human_approval_audit enable row level security;
revoke all on exam_authoring.human_approval_audit from public, anon, authenticated;

create or replace function public.admin_review_exam_authoring_batch(
  p_batch_id uuid,
  p_decision text,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, exam_authoring
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
  v_status text;
begin
  if v_user is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Invalid human decision';
  end if;
  if p_note is null or length(btrim(p_note)) < 5 then
    raise exception 'A review note of at least five characters is required';
  end if;

  select status into v_status
  from exam_authoring.model_batches
  where batch_id = p_batch_id
  for update;
  if not found then raise exception 'Batch not found'; end if;
  if v_status in ('approved','published','rejected') then
    raise exception 'This batch already has a final decision'; 
  end if;

  select count(*) into v_count
  from exam_authoring.model_batch_questions
  where batch_id = p_batch_id;
  if v_count <> 50 then
    raise exception 'Exactly 50 questions are required; found %', v_count;
  end if;

  if exists (
    select 1 from exam_authoring.model_batch_questions q
    where q.batch_id = p_batch_id
      and (
        q.review_status not in ('ai_review','human_review')
        or length(btrim(q.question_text)) < 20
        or jsonb_typeof(q.options) <> 'array'
        or jsonb_array_length(q.options) <> 4
        or not exists (
          select 1 from jsonb_array_elements(q.options) opt
          where (case when jsonb_typeof(opt)='string' then opt #>> '{}' else opt::text end) = q.correct_answer
        )
        or length(btrim(q.explanation)) < 10
      )
  ) then
    raise exception 'Question validation failed; approval was not recorded';
  end if;

  insert into exam_authoring.human_approval_audit(batch_id,reviewed_by,decision,note,question_count)
  values(p_batch_id,v_user,p_decision,btrim(p_note),v_count);

  update exam_authoring.model_batch_questions
  set review_status = p_decision
  where batch_id = p_batch_id;

  update exam_authoring.model_batches
  set status = p_decision
  where batch_id = p_batch_id;

  return jsonb_build_object('success',true,'decision',p_decision,'question_count',v_count);
end;
$$;

create or replace function public.admin_list_exam_human_approval_audit()
returns table (
  audit_id uuid,
  batch_id uuid,
  specialty_name_ar text,
  qualification_name_ar text,
  model_number smallint,
  decision text,
  note text,
  question_count integer,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, exam_authoring
as $$
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return query
  select a.audit_id,a.batch_id,s.name_ar,q.name_ar,b.model_number,a.decision,a.note,a.question_count,a.created_at
  from exam_authoring.human_approval_audit a
  join exam_authoring.model_batches b on b.batch_id=a.batch_id
  join public.exam_specialties s on s.id=b.specialty_id
  join public.exam_qualification_levels q on q.id=b.qualification_level_id
  order by a.created_at desc
  limit 200;
end;
$$;

revoke all on function public.admin_review_exam_authoring_batch(uuid,text,text) from public,anon;
revoke all on function public.admin_list_exam_human_approval_audit() from public,anon;
grant execute on function public.admin_review_exam_authoring_batch(uuid,text,text) to authenticated;
grant execute on function public.admin_list_exam_human_approval_audit() to authenticated;
