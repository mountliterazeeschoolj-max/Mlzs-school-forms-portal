-- Print Desk setup (run once in Supabase → SQL Editor). Safe to re-run.

-- 1. Table for public print requests
create table if not exists public.print_requests (
  id uuid primary key default gen_random_uuid(),
  ref_no text not null unique,
  created_at timestamptz not null default now(),
  requester_name text not null check (char_length(requester_name) between 1 and 100),
  mobile text not null check (mobile ~ '^[0-9]{10}$'),
  purpose text check (purpose is null or char_length(purpose) <= 120),
  color_mode text not null default 'BW' check (color_mode in ('BW','COLOR')),
  copies int not null default 1 check (copies between 1 and 100),
  paper_size text not null default 'A4' check (paper_size in ('A4','A3','4x6','LEGAL')),
  sides text not null default 'SINGLE' check (sides in ('SINGLE','DOUBLE')),
  page_range text check (page_range is null or char_length(page_range) <= 60),
  notes text check (notes is null or char_length(notes) <= 500),
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) between 1 and 10),
  status text not null default 'NEW',
  handled_at timestamptz,
  error text
);
-- (added later) statuses used by the auto-print agent, plus an error message column
alter table public.print_requests add column if not exists error text;
alter table public.print_requests drop constraint if exists print_requests_status_check;
alter table public.print_requests add constraint print_requests_status_check check (status in ('NEW','PRINTING','PRINTED','REJECTED','FAILED'));
alter table public.print_requests enable row level security;

drop policy if exists "anyone can submit print_requests" on public.print_requests;
create policy "anyone can submit print_requests" on public.print_requests
  for insert to anon, authenticated with check (status = 'NEW' and handled_at is null);
drop policy if exists "admin can select print_requests" on public.print_requests;
create policy "admin can select print_requests" on public.print_requests for select to authenticated using (is_admin());
drop policy if exists "admin can update print_requests" on public.print_requests;
create policy "admin can update print_requests" on public.print_requests for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "admin can delete print_requests" on public.print_requests;
create policy "admin can delete print_requests" on public.print_requests for delete to authenticated using (is_admin());

-- 2. Private storage bucket for the uploaded files (15 MB each; PDF and images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('print-uploads', 'print-uploads', false, 15728640,
        array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types, public = false;

drop policy if exists "anyone can upload print files" on storage.objects;
create policy "anyone can upload print files" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'print-uploads' and (storage.foldername(name))[1] = 'requests');
drop policy if exists "admin can read print files" on storage.objects;
create policy "admin can read print files" on storage.objects
  for select to authenticated using (bucket_id = 'print-uploads' and is_admin());
drop policy if exists "admin can delete print files" on storage.objects;
create policy "admin can delete print files" on storage.objects
  for delete to authenticated using (bucket_id = 'print-uploads' and is_admin());
