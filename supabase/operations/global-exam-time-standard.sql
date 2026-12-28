-- Alwan Canary: global per-question time standard
-- Review and execute only after the platform manager approves the preview.
-- Covers every specialty/model currently stored in public.test_questions.
begin;

update public.test_questions
set time_limit_seconds = case
  when question_type = 'written' then 240
  when question_type = 'multiple_choice' then 45
  else time_limit_seconds
end
where question_type in ('written', 'multiple_choice')
  and time_limit_seconds is distinct from case
    when question_type = 'written' then 240
    when question_type = 'multiple_choice' then 45
    else time_limit_seconds
  end;

-- Verification summary
select question_type, count(*) as question_count,
       min(time_limit_seconds) as min_seconds,
       max(time_limit_seconds) as max_seconds,
       count(*) filter (where time_limit_seconds is distinct from
         case when question_type='written' then 240
              when question_type='multiple_choice' then 45
              else time_limit_seconds end) as out_of_standard
from public.test_questions
group by question_type
order by question_type;

commit;
