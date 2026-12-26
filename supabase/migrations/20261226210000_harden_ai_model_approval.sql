-- Keep the AI review dashboard from truncating the official workflow queue.
CREATE OR REPLACE FUNCTION public.get_admin_exam_ai_review_workflows()
 RETURNS SETOF public.admin_exam_ai_review_workflows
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
$function$;

-- Prevent a final model approval while AI-proposed question edits still await human review.
CREATE OR REPLACE FUNCTION public.admin_record_exam_model_human_decision(
  p_test_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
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
      where w.test_id=p_test_id and w.review_scope='model'
        and w.status in ('ai_reviewed_no_changes','human_approved')
    ) then
      raise exception 'يجب إكمال المراجعة الشاملة للنموذج واعتماد تعديلات الأسئلة بشرياً أولاً';
    end if;
    if exists (
      select 1 from public.admin_exam_ai_review_workflows w
      where w.test_id=p_test_id and w.review_scope='model'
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

    if coalesce(v_total,0)=0 then raise exception 'لا يمكن اعتماد نموذج بلا أسئلة'; end if;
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
$function$;
