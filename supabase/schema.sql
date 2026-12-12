create table if not exists public.applicants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  national_id text not null,
  phone text not null,
  position text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  applicant_name text not null,
  national_id text not null,
  position text not null,
  objective_score integer not null default 0,
  essay_score integer not null default 0,
  total_score integer not null default 0,
  status text not null default 'pending_manual_review',
  answers jsonb not null default '{}'::jsonb,
  essay_grades jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.applicants enable row level security;
alter table public.submissions enable row level security;
