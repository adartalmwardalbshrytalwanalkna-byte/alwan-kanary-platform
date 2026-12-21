create table if not exists public.platform_auditor_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  status text not null default 'pending' check (status in ('pending','active','suspended')),
  display_name text not null default 'الجهة الرقابية العليا',
  created_at timestamptz not null default now(),
  approved_by uuid references auth.users(id),
  approved_at timestamptz
);
create table if not exists public.platform_audit_threads (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(btrim(subject)) between 3 and 180),
  priority text not null default 'normal' check (priority in ('normal','important','urgent','critical')),
  status text not null default 'new' check (status in ('new','under_review','approved_for_execution','in_progress','completed','not_approved')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolution_note text
);
create table if not exists public.platform_audit_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.platform_audit_threads(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  body text not null check (length(btrim(body)) between 1 and 10000),
  created_at timestamptz not null default now()
);
create index if not exists platform_audit_threads_created_at_idx on public.platform_audit_threads(created_at desc);
create index if not exists platform_audit_messages_thread_created_idx on public.platform_audit_messages(thread_id, created_at);
alter table public.platform_auditor_access enable row level security;
alter table public.platform_audit_threads enable row level security;
alter table public.platform_audit_messages enable row level security;
drop policy if exists platform_auditor_access_admin_all on public.platform_auditor_access;
create policy platform_auditor_access_admin_all on public.platform_auditor_access for all to authenticated using ((auth.jwt()->'app_metadata'->>'role')='admin') with check ((auth.jwt()->'app_metadata'->>'role')='admin');
drop policy if exists platform_auditor_access_self_read on public.platform_auditor_access;
create policy platform_auditor_access_self_read on public.platform_auditor_access for select to authenticated using (user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'role')='platform_auditor');
drop policy if exists platform_audit_threads_admin_all on public.platform_audit_threads;
create policy platform_audit_threads_admin_all on public.platform_audit_threads for all to authenticated using ((auth.jwt()->'app_metadata'->>'role')='admin') with check ((auth.jwt()->'app_metadata'->>'role')='admin');
drop policy if exists platform_audit_threads_auditor_read on public.platform_audit_threads;
create policy platform_audit_threads_auditor_read on public.platform_audit_threads for select to authenticated using ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active')  );
drop policy if exists platform_audit_threads_auditor_insert on public.platform_audit_threads;
create policy platform_audit_threads_auditor_insert on public.platform_audit_threads for insert to authenticated with check ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active') and created_by=auth.uid() and status='new');
drop policy if exists platform_audit_messages_admin_read on public.platform_audit_messages;
create policy platform_audit_messages_admin_read on public.platform_audit_messages for select to authenticated using ((auth.jwt()->'app_metadata'->>'role')='admin');
drop policy if exists platform_audit_messages_admin_insert on public.platform_audit_messages;
create policy platform_audit_messages_admin_insert on public.platform_audit_messages for insert to authenticated with check ((auth.jwt()->'app_metadata'->>'role')='admin' and author_id=auth.uid() and exists(select 1 from public.platform_audit_threads t where t.id=thread_id));
drop policy if exists platform_audit_messages_auditor_read on public.platform_audit_messages;
create policy platform_audit_messages_auditor_read on public.platform_audit_messages for select to authenticated using ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active') and exists(select 1 from public.platform_audit_threads t where t.id=thread_id));
drop policy if exists platform_audit_messages_auditor_insert on public.platform_audit_messages;
create policy platform_audit_messages_auditor_insert on public.platform_audit_messages for insert to authenticated with check ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active') and author_id=auth.uid() and exists(select 1 from public.platform_audit_threads t where t.id=thread_id));
revoke all on public.platform_auditor_access, public.platform_audit_threads, public.platform_audit_messages from anon;
grant select, insert, update, delete on public.platform_auditor_access to authenticated;
grant select, insert, update, delete on public.platform_audit_threads to authenticated;
grant select, insert on public.platform_audit_messages to authenticated;

create table if not exists public.platform_audit_events (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.platform_audit_threads(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  event_type text not null check (event_type in ('thread_created','status_changed')),
  old_status text,
  new_status text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists platform_audit_events_thread_created_idx on public.platform_audit_events(thread_id, created_at);
alter table public.platform_audit_events enable row level security;
drop policy if exists platform_audit_events_admin_all on public.platform_audit_events;
create policy platform_audit_events_admin_all on public.platform_audit_events for all to authenticated using ((auth.jwt()->'app_metadata'->>'role')='admin') with check ((auth.jwt()->'app_metadata'->>'role')='admin');
drop policy if exists platform_audit_events_auditor_read on public.platform_audit_events;
create policy platform_audit_events_auditor_read on public.platform_audit_events for select to authenticated using ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active'));
drop policy if exists platform_audit_events_auditor_insert on public.platform_audit_events;
create policy platform_audit_events_auditor_insert on public.platform_audit_events for insert to authenticated with check ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and actor_id=auth.uid() and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active') and exists(select 1 from public.platform_audit_threads t where t.id=thread_id and t.created_by=auth.uid()));
create or replace function public.log_platform_audit_thread_event()
returns trigger language plpgsql security invoker set search_path = public, auth
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.platform_audit_events(thread_id,actor_id,event_type,new_status,note)
    values(new.id,auth.uid(),'thread_created',new.status,new.subject);
    return new;
  end if;
  if old.status is distinct from new.status or old.resolution_note is distinct from new.resolution_note then
    insert into public.platform_audit_events(thread_id,actor_id,event_type,old_status,new_status,note)
    values(new.id,auth.uid(),'status_changed',old.status,new.status,new.resolution_note);
  end if;
  return new;
end;
$$;
drop trigger if exists platform_audit_thread_event_log on public.platform_audit_threads;
create trigger platform_audit_thread_event_log after insert or update on public.platform_audit_threads for each row execute function public.log_platform_audit_thread_event();
grant select, insert on public.platform_audit_events to authenticated;

create table if not exists public.platform_audit_attachments (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.platform_audit_threads(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id),
  file_name text not null check (length(file_name) between 1 and 255),
  file_path text not null unique,
  mime_type text,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);
create index if not exists platform_audit_attachments_thread_idx on public.platform_audit_attachments(thread_id,created_at);
alter table public.platform_audit_attachments enable row level security;
drop policy if exists platform_audit_attachments_admin_all on public.platform_audit_attachments;
create policy platform_audit_attachments_admin_all on public.platform_audit_attachments for all to authenticated using ((auth.jwt()->'app_metadata'->>'role')='admin') with check ((auth.jwt()->'app_metadata'->>'role')='admin');
drop policy if exists platform_audit_attachments_auditor_read on public.platform_audit_attachments;
create policy platform_audit_attachments_auditor_read on public.platform_audit_attachments for select to authenticated using ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active'));
drop policy if exists platform_audit_attachments_auditor_insert on public.platform_audit_attachments;
create policy platform_audit_attachments_auditor_insert on public.platform_audit_attachments for insert to authenticated with check ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and uploaded_by=auth.uid() and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active') and exists(select 1 from public.platform_audit_threads t where t.id=thread_id));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('platform-regulatory-attachments','platform-regulatory-attachments',false,10485760,array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists platform_regulatory_files_read on storage.objects;
create policy platform_regulatory_files_read on storage.objects for select to authenticated using (bucket_id='platform-regulatory-attachments' and (((auth.jwt()->'app_metadata'->>'role')='admin') or ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active'))));
drop policy if exists platform_regulatory_files_insert on storage.objects;
create policy platform_regulatory_files_insert on storage.objects for insert to authenticated with check (bucket_id='platform-regulatory-attachments' and (((auth.jwt()->'app_metadata'->>'role')='admin') or ((auth.jwt()->'app_metadata'->>'role')='platform_auditor' and exists(select 1 from public.platform_auditor_access a where a.user_id=auth.uid() and a.status='active'))));
drop policy if exists platform_regulatory_files_admin_delete on storage.objects;
create policy platform_regulatory_files_admin_delete on storage.objects for delete to authenticated using (bucket_id='platform-regulatory-attachments' and (auth.jwt()->'app_metadata'->>'role')='admin');
grant select, insert, delete on public.platform_audit_attachments to authenticated;
