-- Human review for the real public exam template schema.
-- A human approval is an editorial gate only; it never activates or publishes a template.

create table if not exists public.exam_template_human_reviews (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.exam_templates(id) on delete restrict,
  decision text not null check (decision in ('approved','rejected')),
  note text not null check (length(btrim(note)) >= 5),
  question_count integer not null,
  reviewer_id uuid not null,
  reviewed_at timestamptz not null default now()
);
create index if not exists exam_template_human_reviews_template_idx
  on public.exam_template_human_reviews(template_id, reviewed_at desc);
alter table public.exam_template_human_reviews enable row level security;
create policy exam_template_human_reviews_admin_read on public.exam_template_human_reviews
  for select to authenticated using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
grant select on public.exam_template_human_reviews to authenticated;
revoke all on public.exam_template_human_reviews from public, anon, authenticated;

create or replace function public.admin_list_exam_template_reviews()
returns table(
  template_id uuid, title_ar text, specialty_id uuid, specialty_name_ar text,
  variant_number smallint, readiness_status text, is_active boolean,
  question_count bigint, created_at timestamptz
)
language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return query
    select t.id,t.title_ar,t.specialty_id,s.name_ar,t.variant_number,t.readiness_status,t.is_active,
           count(tq.id),t.created_at
    from public.exam_templates t
    join public.exam_specialties s on s.id=t.specialty_id
    left join public.exam_template_questions tq on tq.template_id=t.id
    group by t.id,s.name_ar
    order by t.created_at desc;
end;
$$;

create or replace function public.admin_get_exam_template_review_questions(p_template_id uuid)
returns table(
  question_id uuid, question_order integer, question_text text, options jsonb,
  correct_option_index integer, explanation text, difficulty text
)
language plpgsql stable security definer set search_path=''
as $$
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if not exists(select 1 from public.exam_templates t where t.id=p_template_id) then
    raise exception 'Template not found';
  end if;
  return query
    select q.id,tq.display_order,q.question_text,q.options,q.correct_option_index,q.explanation,q.difficulty
    from public.exam_template_questions tq
    join public.exam_question_bank q on q.id=tq.question_id
    where tq.template_id=p_template_id
    order by tq.display_order,tq.id;
end;
$$;

create or replace function public.admin_review_exam_template(
  p_template_id uuid, p_decision text, p_note text
)
returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  v_count integer;
  v_invalid integer;
  v_active boolean;
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
  if length(btrim(coalesce(p_note,''))) < 5 then raise exception 'Review note must contain at least 5 characters'; end if;

  perform 1 from public.exam_templates t where t.id=p_template_id for update;
  if not found then raise exception 'Template not found'; end if;
  select count(*) into v_count from public.exam_template_questions tq where tq.template_id=p_template_id;

  if p_decision='approved' then
    if v_count <> 50 then raise exception 'Approval requires exactly 50 questions; found %',v_count; end if;
    select count(*) into v_invalid
    from public.exam_template_questions tq
    join public.exam_question_bank q on q.id=tq.question_id
    where tq.template_id=p_template_id and (
      length(btrim(coalesce(q.question_text,''))) < 20
      or jsonb_typeof(q.options) is distinct from 'array'
      or case when jsonb_typeof(q.options)='array' then jsonb_array_length(q.options) <> 4 else true end
      or case when jsonb_typeof(q.options)='array' then
          (select count(*) from jsonb_array_elements(q.options) e where jsonb_typeof(e)='string' and length(btrim(e#>>'{}'))>0) <> 4
        else true end
      or q.correct_option_index is null or q.correct_option_index not between 0 and 3
      or length(btrim(coalesce(q.explanation,''))) < 10
    );
    if v_invalid > 0 then raise exception 'Approval blocked: % questions failed content validation',v_invalid; end if;
  end if;

  -- Record the editorial decision only. is_active is deliberately untouched.
  update public.exam_templates
    set readiness_status=case when p_decision='approved' then 'human_approved' else 'human_rejected' end
    where id=p_template_id;
  insert into public.exam_template_human_reviews(template_id,decision,note,question_count,reviewer_id)
    values(p_template_id,p_decision,btrim(p_note),v_count,auth.uid());
  select is_active into v_active from public.exam_templates where id=p_template_id;
  return jsonb_build_object('success',true,'decision',p_decision,'question_count',v_count,'is_active',v_active,'published',false);
end;
$$;

revoke all on function public.admin_list_exam_template_reviews() from public,anon;
revoke all on function public.admin_get_exam_template_review_questions(uuid) from public,anon;
revoke all on function public.admin_review_exam_template(uuid,text,text) from public,anon;
grant execute on function public.admin_list_exam_template_reviews() to authenticated;
grant execute on function public.admin_get_exam_template_review_questions(uuid) to authenticated;
grant execute on function public.admin_review_exam_template(uuid,text,text) to authenticated;
