-- Eligibility proposal workflow and hardened admin-only read APIs.
-- Proposal rows do not activate eligibility; manager review remains required.

create table if not exists exam_authoring.eligibility_proposals (
  proposal_id uuid primary key default gen_random_uuid(),
  specialty_id uuid not null unique references public.exam_specialties(id) on delete restrict,
  proposed_qualification_codes jsonb not null check (jsonb_typeof(proposed_qualification_codes)='array'),
  rationale text not null,
  canonical_specialty_code text,
  proposal_status text not null default 'pending_manager_review'
    check (proposal_status in ('pending_manager_review','approved','rejected','superseded')),
  created_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text
);
alter table exam_authoring.eligibility_proposals enable row level security;
revoke all on exam_authoring.eligibility_proposals from public,anon,authenticated;

insert into exam_authoring.eligibility_proposals
(specialty_id,proposed_qualification_codes,rationale,canonical_specialty_code)
select s.id,p.levels::jsonb,p.rationale,p.canonical
from public.exam_specialties s
join (values
('business_admin','["diploma","bachelor","master","doctorate"]','مسار الإدارة: الدبلوم للأعمال الإدارية المساندة، والبكالوريوس فأعلى للتحليل والتخطيط والقيادة.','business_admin'),
('data_entry','["secondary","diploma","bachelor"]','إدخال البيانات يعتمد على الدقة وسرعة الكتابة وحماية البيانات؛ لا تتطلب الوظيفة التنفيذية دراسات عليا.','data_entry'),
('drivers','["secondary"]','القيادة التنفيذية تتطلب رخصة مناسبة وفحصاً عملياً؛ المؤهل الأكاديمي ليس بديلاً عن الرخصة.','drivers'),
('electrical_maintenance','["diploma","bachelor"]','الصيانة الكهربائية تتطلب تأهيلاً فنياً أو هندسياً وسلامة كهربائية؛ الدراسات العليا ليست شرطاً تنفيذياً.','electrical_maintenance'),
('financial_audit','["bachelor","master","doctorate"]','التدقيق المالي يتطلب أساساً محاسبياً جامعياً؛ الشهادات المهنية والخبرة تقيّم بصورة مستقلة.','financial_audit'),
('forklift','["secondary","diploma"]','تشغيل الرافعة يتطلب تدريباً وترخيصاً/تقييماً عملياً مناسباً؛ لا حاجة للدراسات العليا.','forklift'),
('human_resources','["diploma","bachelor","master"]','الدبلوم للأعمال المساندة، والبكالوريوس فأعلى لاختصاصات شؤون الموظفين والتحليل والسياسات.','human_resources'),
('hvac_refrigeration','["diploma","bachelor"]','التكييف والتبريد مسار فني تطبيقي؛ يشترط تدريب السلامة والتعامل الصحيح مع وسيط التبريد.','hvac_refrigeration'),
('industrial_control','["diploma","bachelor","master"]','التحكم الصناعي يتطلب أساساً في الكهرباء/الأتمتة؛ الماجستير لمسؤوليات التصميم والتحليل المتقدم.','industrial_control'),
('industrial_security','["secondary","diploma","bachelor"]','يجب فصل حارس الأمن عن مراقب السلامة/اختصاصي HSE؛ المصفوفة تغطي الأدوار التشغيلية والفنية فقط.','industrial_security'),
('industrial_security_v2','["secondary","diploma","bachelor"]','نسخة متوازية من الأمن الصناعي؛ لا تنشأ لها دفعات مستقلة قبل توحيد السجل.','industrial_security'),
('it_networks','["diploma","bachelor","master"]','الشبكات تتطلب دبلوماً تقنياً أو درجة حوسبة؛ الشهادات المهنية والخبرة تقيم بصورة مستقلة.','it_networks'),
('it_specialist_v1','["diploma","bachelor","master"]','نسخة عامة من تقنية المعلومات؛ يوصى بدمجها مع المسار الموحد بعد مراجعة اختلاف المحتوى.','it_networks'),
('legal','["bachelor","master","doctorate"]','المسار القانوني يتطلب مؤهلاً جامعياً قانونياً؛ أي مزاولة مهنية تخضع للتحقق من متطلباتها المحلية.','legal'),
('machine_operators','["secondary","diploma"]','تشغيل المكائن يتطلب أساساً مدرسياً وتدريباً فنياً عملياً وإجراءات سلامة الآلة.','machine_operators'),
('mechanical_maintenance','["diploma","bachelor"]','الصيانة الميكانيكية مسار فني/هندسي؛ لا تشترط الدراسات العليا للوظائف التنفيذية.','mechanical_maintenance'),
('mechatronics','["diploma","bachelor","master"]','الميكاترونكس يجمع الميكانيكا والكهرباء والتحكم؛ المستوى الأعلى مرتبط بوظائف التصميم والبحث.','mechatronics'),
('production','["secondary","diploma","bachelor"]','عامل الإنتاج ومشغل الخط ومشرف الإنتاج وظائف مختلفة؛ المصفوفة للتدرج ولا تمنح أهلية تلقائية لكل مسمى.','production'),
('sales','["secondary","diploma","bachelor"]','المبيعات التنفيذية تقاس بمهارات البيع وخدمة العملاء والمعرفة بالمنتج؛ الدراسات العليا ليست شرطاً.','sales'),
('security_guard','["secondary"]','حارس البوابة يتطلب التعليم الأساسي المناسب والتدريب الأمني واللياقة والإجراءات؛ لا مبرر للدراسات العليا.','security_guard'),
('security_guard_v2','["secondary"]','نسخة ثانية من حراسة البوابات؛ توحيدها مع المسار الأساسي قبل إنشاء دفعات مستقلة.','security_guard'),
('supervision_control','["diploma","bachelor","master"]','الإشراف والرقابة يتطلبان خبرة عملية؛ مستوى المؤهل يحدد وفق نطاق المسؤولية لا المسمى وحده.','supervision_control'),
('warehouse','["secondary","diploma","bachelor"]','أمين المخزن ومراقب المخزون ومدير المخازن أدوار مختلفة؛ المصفوفة تغطي تدرجها دون اشتراط دراسات عليا.','warehouse')
) as p(code,levels,rationale,canonical) on p.code=s.code
where s.is_active
on conflict (specialty_id) do update set proposed_qualification_codes=excluded.proposed_qualification_codes,
 rationale=excluded.rationale,canonical_specialty_code=excluded.canonical_specialty_code;

create or replace function public.admin_list_exam_eligibility_proposals()
returns table (
 proposal_id uuid, specialty_code text, specialty_name_ar text,
 proposed_qualification_codes jsonb, rationale text, canonical_specialty_code text,
 proposal_status text
)
language plpgsql stable security definer
set search_path=pg_catalog,public,exam_authoring
as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 return query
 select p.proposal_id,s.code,s.name_ar,p.proposed_qualification_codes,p.rationale,p.canonical_specialty_code,p.proposal_status
 from exam_authoring.eligibility_proposals p join public.exam_specialties s on s.id=p.specialty_id
 order by s.name_ar;
end;
$$;
revoke all on function public.admin_list_exam_eligibility_proposals() from public,anon;
grant execute on function public.admin_list_exam_eligibility_proposals() to authenticated;

create or replace function public.admin_list_exam_authoring_batches()
returns table (
  batch_id uuid, specialty_code text, specialty_name_ar text, qualification_code text,
  qualification_name_ar text, qualification_rank smallint, model_number smallint, status text,
  question_count bigint, expected_question_count smallint, created_at timestamptz
)
language plpgsql stable security definer
set search_path=pg_catalog,public,exam_authoring
as $$
begin
 if auth.uid() is null or coalesce(auth.jwt()->'app_metadata'->>'role','') <> 'admin' then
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
revoke all on function public.admin_list_exam_authoring_batches() from public,anon;
grant execute on function public.admin_list_exam_authoring_batches() to authenticated;
