-- Align the model bank with the six-model standard and separate final approval from human review.
begin;

alter table exam_authoring.model_batches
  drop constraint if exists model_batches_five_model_standard;
alter table exam_authoring.model_batches
  drop constraint if exists model_batches_six_model_standard;
alter table exam_authoring.model_batches
  add constraint model_batches_six_model_standard
  check ((model_number between 1 and 6) or is_retired = true);

create table if not exists exam_authoring.final_approval_audit (
  audit_id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references exam_authoring.model_batches(batch_id) on delete restrict,
  approved_by uuid not null references auth.users(id) on delete restrict,
  note text not null check (length(btrim(note)) >= 5),
  question_count integer not null check (question_count = 50),
  approved_at timestamptz not null default now(),
  constraint final_approval_audit_one_per_batch unique(batch_id)
);
alter table exam_authoring.final_approval_audit enable row level security;
revoke all on exam_authoring.final_approval_audit from anon, authenticated;

create or replace function public.admin_final_approve_exam_authoring_batch(p_batch_id uuid,p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_status text;
  v_count integer;
  v_bad integer;
  v_duplicate integer;
begin
  if v_user is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_note is null or length(btrim(p_note)) < 5 then
    raise exception 'A final approval note of at least five characters is required';
  end if;
  select b.status into v_status
  from exam_authoring.model_batches b
  where b.batch_id=p_batch_id and b.is_retired=false
  for update;
  if not found then raise exception 'Batch not found or retired'; end if;
  if v_status <> 'approved' then
    raise exception 'Batch must pass human review before final approval';
  end if;
  if exists(select 1 from exam_authoring.final_approval_audit a where a.batch_id=p_batch_id) then
    raise exception 'This batch already has final approval';
  end if;
  select count(*) into v_count from exam_authoring.model_batch_questions q where q.batch_id=p_batch_id;
  if v_count <> 50 then raise exception 'Exactly 50 questions are required; found %',v_count; end if;
  select count(*) into v_bad
  from exam_authoring.model_batch_questions q
  where q.batch_id=p_batch_id and (
    q.review_status <> 'approved'
    or length(btrim(coalesce(q.question_text,''))) < 20
    or jsonb_typeof(q.options) <> 'array'
    or jsonb_array_length(q.options) <> 4
    or not exists (
      select 1 from jsonb_array_elements(q.options) opt
      where (case when jsonb_typeof(opt)='string' then opt #>> '{}' else coalesce(opt->>'text',opt->>'label',opt::text) end)=q.correct_answer
    )
    or length(btrim(coalesce(q.explanation,''))) < 10
  );
  if v_bad <> 0 then raise exception 'Final quality gate failed for % question(s)',v_bad; end if;
  select count(*) into v_duplicate from (
    select coalesce(nullif(q.normalized_question_hash,''),lower(regexp_replace(btrim(q.question_text),'\s+',' ','g'))) k
    from exam_authoring.model_batch_questions q where q.batch_id=p_batch_id
    group by 1 having count(*)>1
  ) d;
  if v_duplicate <> 0 then raise exception 'Duplicate questions detected inside this model'; end if;
  insert into exam_authoring.final_approval_audit(batch_id,approved_by,note,question_count)
  values(p_batch_id,v_user,btrim(p_note),v_count);
  return jsonb_build_object('success',true,'final_approved',true,'published',false,'question_count',v_count);
end;
$function$;
revoke all on function public.admin_final_approve_exam_authoring_batch(uuid,text) from public,anon;
grant execute on function public.admin_final_approve_exam_authoring_batch(uuid,text) to authenticated;

create or replace function public.admin_list_exam_authoring_final_approvals()
returns table(batch_id uuid,approved_at timestamptz,note text,approved_by uuid)
language plpgsql
stable
security definer
set search_path=''
as $function$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 return query select a.batch_id,a.approved_at,a.note,a.approved_by
 from exam_authoring.final_approval_audit a order by a.approved_at desc;
end;
$function$;
revoke all on function public.admin_list_exam_authoring_final_approvals() from public,anon;
grant execute on function public.admin_list_exam_authoring_final_approvals() to authenticated;


create or replace function public.admin_list_exam_authoring_human_audit()
returns table(batch_id uuid,decision text,note text,created_at timestamptz,question_count integer)
language plpgsql
stable
security definer
set search_path=''
as $function$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 return query select a.batch_id,a.decision,a.note,a.created_at,a.question_count
 from exam_authoring.human_approval_audit a order by a.created_at desc limit 100;
end;
$function$;
revoke all on function public.admin_list_exam_authoring_human_audit() from public,anon;
grant execute on function public.admin_list_exam_authoring_human_audit() to authenticated;

commit;
