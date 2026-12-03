-- 010: Betterway OS Case Logins, Mandatory Co-Borrower Parity, Creator-Only Isolation & Client Application Portal
-- Canonical Locked Baseline v4.1.0-sovereign-difc

create table if not exists public.case_logins (
  id text primary key,
  ref_id text not null unique,
  created_by_user_id text not null,
  created_by_name text not null,
  created_by_role text not null,
  created_date_dubai date not null,
  source_lead_id text,
  lead_channel text not null default 'Direct',
  pipeline_stage text not null default '04_COLLECT_PAPERS',
  property_details jsonb not null default '{}'::jsonb,
  main_applicant jsonb not null,
  co_borrower jsonb not null,
  stage_history jsonb not null default '[]'::jsonb,
  portal_activated boolean not null default false,
  portal_activated_at timestamptz,
  portal_temp_password_hash text not null,
  portal_password_hash text,
  portal_last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_main_work_email check (coalesce(main_applicant->>'workEmail', '') <> ''),
  constraint chk_coborrower_work_email check (coalesce(co_borrower->>'workEmail', '') <> '')
);

create index if not exists idx_case_logins_creator on public.case_logins (created_by_user_id, created_date_dubai desc);
create index if not exists idx_case_logins_stage on public.case_logins (pipeline_stage, created_date_dubai desc);
create index if not exists idx_case_logins_ref_id on public.case_logins (ref_id);

create table if not exists public.case_login_documents (
  id text primary key,
  case_login_id text not null references public.case_logins(id) on delete cascade,
  owner_role text not null check (owner_role in ('main_applicant', 'co_borrower', 'property')),
  category text not null,
  doc_name text not null,
  mandatory boolean not null default true,
  status text not null default 'pending' check (status in ('pending', 'uploaded', 'verified', 'rejected')),
  file_name text,
  file_size_bytes bigint,
  mime_type text,
  uploaded_by text check (uploaded_by in ('staff', 'client')),
  uploaded_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_case_login_docs_case on public.case_login_documents (case_login_id, owner_role);

create table if not exists public.case_login_notes (
  id text primary key,
  case_login_id text not null references public.case_logins(id) on delete cascade,
  author_type text not null check (author_type in ('staff', 'client')),
  author_name text not null,
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.case_logins enable row level security;
alter table public.case_login_documents enable row level security;
alter table public.case_login_notes enable row level security;
