-- Human review gate for isolated exam-authoring models.
-- Keeps all decisions and notes auditable; never publishes a model to applicants.

alter table exam_authoring.model_batches
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_note text;

create table if not exists exam_authoring.model_batch_reviews (
  review_id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references exam_authoring.model_batches(batch_id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  review_note text not null check (length(btrim(review_note)) >= 5),
  question_count integer not null,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default now()
);
create index if not exists model_batch_reviews_batch_idx
  on exam_authoring.model_batch_reviews(batch_id, reviewed_at desc);

alter table exam_authoring.model_batch_reviews enable row level security;
revoke all on exam_authoring.model_batch_reviews from public, anon, authenticated;

create or replace function public.admin_get_exam_authoring_batch_questions(p_batch_id uuid)
returns table (
  question_id uuid,
  question_order smallint,
  question_text text,
  options jsonb,
  correct_answer text,
  explanation text,
  difficulty_level text,
  review_status text
)
language plpgsql stable security definer
set search_path=pg_catalog,public,exam_authoring
as $$
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return query
    select q.question_id,q.question_order,q.question_text,q.options,q.correct_answer,
           q.explanation,q.difficulty_level,q.review_status
    from exam_authoring.model_batch_questions q
    where q.batch_id=p_batch_id
    order by q.question_order;
end;
$$;
revoke all on function public.admin_get_exam_authoring_batch_questions(uuid) from public,anon;
grant execute on function public.admin_get_exam_authoring_batch_questions(uuid) to authenticated;

create or replace function public.admin_review_exam_authoring_batch(
  p_batch_id uuid,
  p_decision text,
  p_note text
)
returns void
language plpgsql security definer
set search_path=pg_catalog,public,exam_authoring
as $$
declare
  v_status text;
  v_count integer;
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Invalid review decision';
  end if;
  if length(btrim(coalesce(p_note,''))) < 5 then
    raise exception 'A human review note of at least 5 characters is required';
  end if;

  select b.status into v_status
  from exam_authoring.model_batches b
  where b.batch_id=p_batch_id
  for update;
  if not found then raise exception 'Model batch not found'; end if;
  if v_status='published' then raise exception 'Published models cannot be reviewed from this screen'; end if;

  select count(*) into v_count
  from exam_authoring.model_batch_questions q
  where q.batch_id=p_batch_id;

  if p_decision='approved' then
    if v_count <> 50 then
      raise exception 'Approval requires exactly 50 questions; found %',v_count;
    end if;
    if exists (
      select 1
      from exam_authoring.model_batch_questions q
      where q.batch_id=p_batch_id
        and (
          length(btrim(coalesce(q.question_text,''))) < 20
          or case
               when jsonb_typeof(q.options) = 'array'
               then jsonb_array_length(q.options) <> 4
               else true
             end
          or length(btrim(coalesce(q.explanation,''))) < 10
          or case
               when jsonb_typeof(q.options) = 'array'
               then not exists (
                 select 1
                 from jsonb_array_elements_text(q.options) opt
                 where opt=q.correct_answer
               )
               else true
             end
        )
    ) then
      raise exception 'Approval blocked: question text, four options, answer key, or explanation validation failed';
    end if;
    update exam_authoring.model_batch_questions
      set review_status='approved'
      where batch_id=p_batch_id;
  else
    update exam_authoring.model_batch_questions
      set review_status='rejected'
      where batch_id=p_batch_id;
  end if;

  update exam_authoring.model_batches
    set status=p_decision,reviewed_by=auth.uid(),reviewed_at=now(),review_note=btrim(p_note)
    where batch_id=p_batch_id;

  insert into exam_authoring.model_batch_reviews
    (batch_id,decision,review_note,question_count,reviewed_by)
  values (p_batch_id,p_decision,btrim(p_note),v_count,auth.uid());
end;
$$;
revoke all on function public.admin_review_exam_authoring_batch(uuid,text,text) from public,anon;
grant execute on function public.admin_review_exam_authoring_batch(uuid,text,text) to authenticated;
