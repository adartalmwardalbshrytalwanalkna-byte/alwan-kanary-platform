-- Read-only diagnostic: this query does not create, alter, or delete anything.
-- Run in Supabase SQL Editor to inspect only the existing platform tables.
select
  table_name,
  ordinal_position,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'applicants',
    'applicant_test_links',
    'tests',
    'test_questions',
    'test_attempts',
    'test_responses'
  )
order by table_name, ordinal_position;

-- Read-only check of row-level security status for the same tables.
select
  schemaname,
  tablename,
  rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'applicants',
    'applicant_test_links',
    'tests',
    'test_questions',
    'test_attempts',
    'test_responses'
  )
order by tablename;
