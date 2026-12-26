-- Final safety gates for bulk AI review in the official Alwan Canary database.
-- AI-applied changes disable the whole test until all review workflows are complete
-- and a human manager approves the model.

CREATE OR REPLACE FUNCTION public.admin_record_exam_model_human_decision(p_test_id uuid, p_decision text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_total integer;
  v_inactive integer;
  v_invalid integer;
  v_pending_ai integer;
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'هذه العملية مخصصة لمدير المنصة الرسمي';
  end if;
  if p_decision not in ('approved','rejected','revision_requested') then
    raise exception 'قرار المراجعة غير صالح';
  end if;
  if p_decision<>'approved' and length(trim(coalesce(p_note,'')))<5 then
    raise exception 'اكتب سبب الرفض أو طلب التعديل بوضوح';
  end if;
  if not exists(select 1 from public.tests where test_id=p_test_id) then
    raise exception 'نموذج الاختبار غير موجود';
  end if;

  if p_decision='approved' then
    if not exists (
      select 1 from public.admin_exam_ai_review_workflows w
      where w.test_id=p_test_id
        and w.review_scope='model'
        and w.status in ('ai_reviewed_no_changes','human_approved')
    ) then
      raise exception 'يجب إكمال المراجعة الشاملة للنموذج واعتماد تعديلات الأسئلة بشرياً أولاً';
    end if;
    if exists (
      select 1 from public.admin_exam_ai_review_workflows w
      where w.test_id=p_test_id
        and w.status in ('awaiting_execution_approval','ai_processing','awaiting_publish_approval','published')
    ) then
      raise exception 'لا يمكن اعتماد النموذج بينما توجد معالجة شاملة معلقة';
    end if;

    select count(*),
      count(*) filter(where not q.is_active),
      count(*) filter(where
        length(btrim(coalesce(q.question_text,'')))<5 or coalesce(q.points,0)<=0
        or case when q.question_type='written' or q.requires_manual_grading
          then nullif(btrim(coalesce(q.grading_rubric,'')),'') is null
          else case when jsonb_typeof(q.options)='array' then jsonb_array_length(q.options)<>4 else true end
            or q.correct_answer is null or q.correct_answer='null'::jsonb
        end),
      count(*) filter(where q.ai_review_status='needs_human_review')
    into v_total,v_inactive,v_invalid,v_pending_ai
    from public.test_questions q where q.test_id=p_test_id;

    if coalesce(v_total,0)=0 then
      raise exception 'لا يمكن اعتماد نموذج بلا أسئلة';
    end if;
    if v_pending_ai>0 then
      raise exception 'لا يمكن اعتماد النموذج: توجد % أسئلة تنتظر الاعتماد البشري لتعديلات الذكاء الاصطناعي',v_pending_ai;
    end if;
    if v_inactive>0 then
      raise exception 'لا يمكن اعتماد النموذج: ما زال هناك % سؤالاً غير معتمد بشرياً أو غير مفعّل',v_inactive;
    end if;
    if v_invalid>0 then
      raise exception 'لا يمكن اعتماد النموذج: توجد % أسئلة تحتاج استكمالاً قبل الاعتماد',v_invalid;
    end if;
  end if;

  insert into public.admin_exam_model_human_approvals(test_id,reviewer_id,decision,note)
  values(p_test_id,auth.uid(),p_decision,nullif(left(trim(coalesce(p_note,'')),3000),''))
  returning id into v_id;

  update public.tests set is_active=(p_decision='approved') where test_id=p_test_id;
  return jsonb_build_object('success',true,'approval_id',v_id,'decision',p_decision,'is_active',(p_decision='approved'));
end
$function$
;

CREATE OR REPLACE FUNCTION public.approve_admin_exam_ai_review_publish(p_workflow_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.admin_exam_ai_review_workflows%rowtype;
  patch jsonb;
  qid uuid;
  before_row jsonb;
  after_row jsonb;
  opts jsonb;
  v_correct_answer jsonb;
  qtext text;
  points_value numeric;
  seconds_value integer;
  n integer := 0;
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'موافقة مدير المنصة مطلوبة للتطبيق';
  end if;
  select * into v from public.admin_exam_ai_review_workflows where id=p_workflow_id for update;
  if not found or v.status<>'awaiting_publish_approval' or v.ai_analysis is null then
    raise exception 'يجب إكمال التحليل ومراجعته أولاً';
  end if;
  if jsonb_typeof(v.ai_analysis->'question_patches')<>'array'
     or jsonb_array_length(v.ai_analysis->'question_patches')=0 then
    raise exception 'لا توجد مقترحات قابلة للتطبيق';
  end if;
  for patch in select value from jsonb_array_elements(v.ai_analysis->'question_patches') loop
    qid := (patch->>'question_id')::uuid;
    if not exists(select 1 from public.test_questions q
      where q.id=qid and q.test_id=v.test_id and (v.question_id is null or q.id=v.question_id)) then
      raise exception 'يوجد سؤال خارج نموذج الاختبار المحدد';
    end if;
    qtext := nullif(btrim(patch->>'question_text'),'');
    opts := patch->'options';
    v_correct_answer := coalesce(patch->'correct_answer',to_jsonb(patch->>'model_answer'));
    points_value := (patch->>'points')::numeric;
    seconds_value := (patch->>'time_limit_seconds')::integer;
    if qtext is null or length(qtext)<20 then raise exception 'نص السؤال المقترح غير مكتمل'; end if;
    if jsonb_typeof(opts)<>'array' or jsonb_array_length(opts)<>4 then raise exception 'يجب أن يحتوي السؤال على أربعة خيارات'; end if;
    if v_correct_answer is null or v_correct_answer='null'::jsonb then raise exception 'الإجابة الصحيحة مطلوبة'; end if;
    if points_value is null or points_value<=0 or points_value>100 then raise exception 'درجة السؤال غير صالحة'; end if;
    if seconds_value is null or seconds_value<10 or seconds_value>1800 then raise exception 'زمن السؤال غير صالح'; end if;
    select to_jsonb(q) into before_row from public.test_questions q where q.id=qid for update;
    update public.test_questions q set question_text=qtext,options=opts,correct_answer=v_correct_answer,
      points=points_value,time_limit_seconds=seconds_value,
      ai_review_status='needs_human_review',
      ai_review_notes=left(coalesce(patch->>'quality_notes','تم تعديل آلي؛ يلزم اعتماد خبير بشري قبل التفعيل'),1000),
      ai_reviewed_at=now()
      where q.id=qid returning to_jsonb(q) into after_row;
    insert into public.admin_exam_ai_review_audit(workflow_id,question_id,before_snapshot,after_snapshot,approved_by)
      values(v.id,qid,before_row,after_row,auth.uid());
    n:=n+1;
  end loop;
  -- Disable the entire test as soon as AI changes are applied; re-enable only after final model-level human approval.
  update public.tests set is_active=false where test_id=v.test_id;
  update public.admin_exam_ai_review_workflows set status='published',publish_approved_by=auth.uid(),
    publish_approved_at=now(),published_at=now(),updated_at=now() where id=v.id;
  return jsonb_build_object('success',true,'status','published','updated_questions',n,
    'note','تم تطبيق التعديلات مع إبقاء الأسئلة بحاجة لاعتماد خبير بشري قبل تفعيلها.');
end $function$
;

CREATE OR REPLACE FUNCTION public.get_admin_exam_ai_review_workflows()
 RETURNS SETOF admin_exam_ai_review_workflows
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
    raise exception 'غير مصرح بعرض سجل مراجعة الاختبارات';
  end if;
  return query
    select w.* from public.admin_exam_ai_review_workflows w
    order by w.created_at desc
    limit 5000;
end
$function$
;
