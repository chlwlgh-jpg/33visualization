create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null default '',
  avatar_url text,
  language text not null default 'en',
  default_chart_type text not null default 'bar',
  default_graph_type text not null default 'bar',
  theme text not null default 'light' check (theme in ('light', 'dark')),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.charts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  chart_type text not null default 'bar',
  data jsonb not null,
  created_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'charts'
      and column_name = 'graph_type'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'charts'
      and column_name = 'chart_type'
  ) then
    alter table public.charts rename column graph_type to chart_type;
  end if;
end $$;

alter table public.profiles drop constraint if exists profiles_default_graph_type_check;
alter table public.profiles drop constraint if exists profiles_default_chart_type_check;
alter table public.profiles drop constraint if exists profiles_language_check;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists language text not null default 'en';
alter table public.profiles add column if not exists default_chart_type text not null default 'bar';
update public.profiles
set default_chart_type = default_graph_type
where default_chart_type is null;

alter table public.profiles
  add constraint profiles_default_graph_type_check
  check (default_graph_type in ('bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar', 'heatmap', 'treemap'));
alter table public.profiles
  add constraint profiles_default_chart_type_check
  check (default_chart_type in ('bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar', 'heatmap', 'treemap'));
alter table public.profiles
  add constraint profiles_language_check
  check (language in ('en', 'ko'));

alter table public.charts add column if not exists chart_type text not null default 'bar';
alter table public.charts
  add column if not exists project_id uuid references public.projects(id) on delete cascade;

create index if not exists projects_user_id_updated_at_idx
  on public.projects (user_id, updated_at desc);

create index if not exists charts_project_id_created_at_idx
  on public.charts (project_id, created_at desc);

alter table public.charts drop constraint if exists charts_graph_type_check;
alter table public.charts drop constraint if exists charts_chart_type_check;
alter table public.charts
  add constraint charts_chart_type_check
  check (chart_type in (
    'bar',
    'line',
    'area',
    'pie',
    'doughnut',
    'scatter',
    'radar',
    'function',
    'heatmap',
    'treemap',
    'diagram',
    'infographic'
  ));

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.charts enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_delete_own" on public.profiles;

create policy "profiles_select_own"
  on public.profiles for select
  using (id = auth.uid());

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (id = auth.uid());

create policy "profiles_update_own"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles_delete_own"
  on public.profiles for delete
  using (id = auth.uid());

drop policy if exists "projects_select_own" on public.projects;
drop policy if exists "projects_insert_own" on public.projects;
drop policy if exists "projects_update_own" on public.projects;
drop policy if exists "projects_delete_own" on public.projects;

create policy "projects_select_own"
  on public.projects for select
  using (user_id = auth.uid());

create policy "projects_insert_own"
  on public.projects for insert
  with check (user_id = auth.uid());

create policy "projects_update_own"
  on public.projects for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "projects_delete_own"
  on public.projects for delete
  using (user_id = auth.uid());

drop policy if exists "charts_select_own" on public.charts;
drop policy if exists "charts_insert_own" on public.charts;
drop policy if exists "charts_update_own" on public.charts;
drop policy if exists "charts_delete_own" on public.charts;

create policy "charts_select_own"
  on public.charts for select
  using (user_id = auth.uid());

create policy "charts_insert_own"
  on public.charts for insert
  with check (
    user_id = auth.uid()
    and (
      project_id is null
      or exists (
        select 1
        from public.projects
        where projects.id = charts.project_id
          and projects.user_id = auth.uid()
      )
    )
  );

create policy "charts_update_own"
  on public.charts for update
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      project_id is null
      or exists (
        select 1
        from public.projects
        where projects.id = charts.project_id
          and projects.user_id = auth.uid()
      )
    )
  );

create policy "charts_delete_own"
  on public.charts for delete
  using (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_select_public" on storage.objects;
drop policy if exists "avatars_insert_own" on storage.objects;
drop policy if exists "avatars_update_own" on storage.objects;
drop policy if exists "avatars_delete_own" on storage.objects;

create policy "avatars_select_public"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "avatars_insert_own"
  on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "avatars_update_own"
  on storage.objects for update
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "avatars_delete_own"
  on storage.objects for delete
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nickname', ''))
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
