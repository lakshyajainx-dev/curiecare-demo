-- ---------- One login, several clinics; second sign-in step ----------
alter table members drop constraint members_user_id_key;
alter table members add unique(clinic_id, user_id);
create index on members(user_id);
alter table sessions add column member_id uuid references members on delete cascade;
update sessions s set member_id=(select m.id from members m where m.user_id=s.user_id);
alter table users add column totp text, add column totp_step bigint not null default 0, add column backup_codes jsonb not null default '[]';
alter table clinics add column need_second boolean not null default false;
create table signin_steps(id text primary key, user_id uuid not null references users on delete cascade, expires_at timestamptz not null);

-- ---------- New records ----------
alter table patients add column abha text not null default '', add unique(clinic_id, id);
alter table prescriptions add column codes jsonb not null default '[]';
create table appointments(
  id uuid primary key default gen_random_uuid(), clinic_id uuid not null references clinics on delete cascade, patient_id uuid not null,
  date date not null, time text not null default '', reason text not null default '', status text not null check(status in ('asked','booked','arrived','cancelled')),
  created_at timestamptz not null default now(), foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade);
create index on appointments(clinic_id, date);
create index on appointments(patient_id);
-- A file belongs either to a clinic's patient or to a person who added it to their own account. The bytes are encrypted before they arrive here.
create table documents(
  id uuid primary key default gen_random_uuid(), clinic_id uuid references clinics on delete cascade, patient_id uuid, person_id uuid references people on delete cascade,
  title text not null, kind text not null check(kind in ('lab','scan','letter','other')), date date not null, mime text not null check(mime in ('application/pdf','image/jpeg','image/png')),
  size int not null, data bytea not null, added_by text not null, removed boolean not null default false, created_at timestamptz not null default now(),
  foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade,
  check((clinic_id is not null and patient_id is not null and person_id is null) or (clinic_id is null and patient_id is null and person_id is not null)));
create index on documents(patient_id, date desc);
create index on documents(person_id, date desc);
create table results(
  id uuid primary key default gen_random_uuid(), clinic_id uuid not null references clinics on delete cascade, patient_id uuid not null, document_id uuid references documents on delete cascade,
  date date not null, test text not null, value numeric not null, unit text not null default '', low numeric, high numeric, added_by text not null, created_at timestamptz not null default now(),
  foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade);
create index on results(patient_id, test, date);
create table views(id bigint generated always as identity primary key, clinic_id uuid not null references clinics on delete cascade, patient_id uuid not null references patients on delete cascade, who text not null, what text not null, at timestamptz not null default now());
create index on views(clinic_id, id desc);

-- A record can never point at another clinic's patient, whatever the app asks for.
alter table visits add foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade;
alter table prescriptions add foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade;
alter table grants add foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade;
alter table links add foreign key(clinic_id, patient_id) references patients(clinic_id, id) on delete cascade;

-- ---------- The database decides who sees what ----------
-- Every signed-in request runs as curiecare_app, which cannot skip these rules. If the app asks for the wrong row, it gets nothing.
do $$ begin if not exists(select from pg_roles where rolname='curiecare_app') then create role curiecare_app nologin; end if; end $$;
do $$ begin if not (select rolsuper from pg_roles where rolname=current_user) then execute format('grant curiecare_app to %I', current_user); end if; end $$;
grant usage on schema public to curiecare_app;

create function app_clinic() returns uuid language sql stable as $$ select nullif(current_setting('app.cid', true), '')::uuid $$;
create function app_user() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
create function app_member() returns uuid language sql stable as $$ select nullif(current_setting('app.mid', true), '')::uuid $$;
create function app_role() returns text language sql stable as $$ select coalesce(current_setting('app.kind', true), '') $$;
-- These look past the rules on purpose, and only ever answer about the signed-in person or clinic.
create function my_people() returns setof uuid language sql stable security definer set search_path=public,pg_temp as $$ select id from people where user_id=app_user() $$;
create function my_files() returns setof uuid language sql stable security definer set search_path=public,pg_temp as $$ select t.id from patients t join people p on p.id=t.person_id where p.user_id=app_user() $$;
create function my_clinics() returns setof uuid language sql stable security definer set search_path=public,pg_temp as $$
  select t.clinic_id from patients t join people p on p.id=t.person_id where p.user_id=app_user() union select g.clinic_id from grants g join people p on p.id=g.person_id where p.user_id=app_user() $$;
create function clinic_users() returns setof uuid language sql stable security definer set search_path=public,pg_temp as $$ select user_id from members where clinic_id=app_clinic() $$;
create function clinic_people() returns setof uuid language sql stable security definer set search_path=public,pg_temp as $$ select person_id from grants where clinic_id=app_clinic() and (status='asked' or (status='active' and expires_at>now())) $$;
create function doctor_users() returns setof uuid language sql stable security definer set search_path=public,pg_temp as $$ select m.user_id from members m join clinics k on k.id=m.clinic_id where m.role='doctor' and k.demo_id is null and app_role()='owner' $$;

/* The only way to another clinic's records. The patient's permission, the clock, how much was shared, and telling the patient
   are all handled here, inside the database, so no page can forget one of them. */
create function outside_records(p_patient uuid) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare g record; who_name text; clinic_name text; rx jsonb; docs jsonb;
begin
  if app_role() <> 'doctor' then return null; end if;
  select x.*, p.name person into g from grants x join people p on p.id=x.person_id join patients t on t.id=x.patient_id and t.clinic_id=x.clinic_id
    where x.patient_id=p_patient and x.clinic_id=app_clinic() and x.status='active' and x.expires_at>now() order by x.everything desc, x.expires_at desc limit 1;
  if not found then return null; end if;
  select name into who_name from users where id=app_user(); select name into clinic_name from clinics where id=app_clinic();
  insert into looks(person_id,who,clinic) select g.person_id, who_name, clinic_name where not exists(select 1 from looks where person_id=g.person_id and who=who_name and clinic=clinic_name and at>now()-interval '5 minutes');
  select coalesce(jsonb_agg(j order by d desc, i desc), '[]') into rx from (
    select r.date d, r.issued_at i, jsonb_build_object('date', r.date, 'issued_at', r.issued_at, 'clinic', k.name, 'doctor', r.head->>'doctor', 'allergies', t.allergies, 'meds', r.meds, 'tests', r.tests,
      'diagnosis', case when g.everything then r.diagnosis else '' end, 'advice', case when g.everything then r.advice else '' end) j
    from prescriptions r join patients t on t.id=r.patient_id join clinics k on k.id=r.clinic_id where t.person_id=g.person_id and r.clinic_id<>app_clinic() and r.status='issued') a;
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'date', d.date, 'clinic', coalesce(k.name, 'Added by the patient')) order by d.date desc), '[]') into docs
    from documents d left join patients t on t.id=d.patient_id left join clinics k on k.id=d.clinic_id
    where g.everything and not d.removed and ((t.person_id=g.person_id and d.clinic_id<>app_clinic()) or d.person_id=g.person_id);
  return jsonb_build_object('person', g.person, 'everything', g.everything, 'expires_at', g.expires_at, 'rows', rx, 'documents', docs);
end $$;
/* One shared file from outside, under the same permission. */
create function outside_document(p_patient uuid, p_document uuid) returns table(title text, mime text, data bytea) language plpgsql security definer set search_path=public,pg_temp as $$
declare o jsonb := outside_records(p_patient);
begin
  if o is null or not exists(select 1 from jsonb_array_elements(o->'documents') e where (e->>'id')::uuid=p_document) then return; end if;
  return query select d.title, d.mime, d.data from documents d where d.id=p_document;
end $$;
revoke execute on function my_people(), my_files(), my_clinics(), clinic_users(), clinic_people(), doctor_users(), outside_records(uuid), outside_document(uuid,uuid) from public;
grant execute on function app_clinic(), app_user(), app_member(), app_role(), my_people(), my_files(), my_clinics(), clinic_users(), clinic_people(), doctor_users(), outside_records(uuid), outside_document(uuid,uuid) to curiecare_app;

-- Column by column where it matters: passwords and sign-in secrets are never readable here. Nothing clinical can be deleted.
grant select(id,name,login,owner,demo_id,created_at,seen_at) on users to curiecare_app;
grant select on clinics, members, people, looks, settings to curiecare_app;
grant update(name,address,phone,fee,paper,hindi,need_second) on clinics to curiecare_app;
grant update(qualification,reg_no,council,status,status_note,status_at,active) on members to curiecare_app;
grant select, insert, update on visits, appointments to curiecare_app;
grant select, insert on patients, grants to curiecare_app;
grant update(name,sex,born,phone,guardian,allergies,conditions,archived,abha) on patients to curiecare_app;
grant update(status,everything,expires_at) on grants to curiecare_app;
grant select, insert on prescriptions, results, audit, views to curiecare_app;
grant update(status,reason) on prescriptions to curiecare_app;
grant select, insert on documents to curiecare_app;
grant update(removed) on documents to curiecare_app;
grant select, insert, update, delete on templates to curiecare_app;
grant insert, update on settings to curiecare_app;
do $$ declare t text; begin foreach t in array array['users','sessions','attempts','settings','clinics','members','people','patients','links','visits','prescriptions','templates','grants','share_codes','looks','audit','signin_steps','appointments','documents','results','views'] loop execute format('alter table %I enable row level security', t); end loop; end $$;

create policy see on users for select to curiecare_app using (id=app_user() or id in (select clinic_users()) or id in (select doctor_users()));
create policy see on settings for select to curiecare_app using (true);
create policy add on settings for insert to curiecare_app with check (app_role()='owner');
create policy change on settings for update to curiecare_app using (app_role()='owner');
create policy see on clinics for select to curiecare_app using (id=app_clinic() or id in (select my_clinics()) or (app_role()='owner' and demo_id is null));
create policy change on clinics for update to curiecare_app using (id=app_clinic());
create policy see on members for select to curiecare_app using (clinic_id=app_clinic() or user_id=app_user() or app_role()='owner');
create policy change on members for update to curiecare_app using (clinic_id=app_clinic() or app_role()='owner');
create policy see on people for select to curiecare_app using (user_id=app_user() or id in (select clinic_people()));
create policy see on patients for select to curiecare_app using (clinic_id=app_clinic() or id in (select my_files()));
create policy add on patients for insert to curiecare_app with check (clinic_id=app_clinic());
create policy change on patients for update to curiecare_app using (clinic_id=app_clinic());
create policy clinic on visits to curiecare_app using (clinic_id=app_clinic());
create policy see on prescriptions for select to curiecare_app using (clinic_id=app_clinic() or patient_id in (select my_files()));
create policy add on prescriptions for insert to curiecare_app with check (clinic_id=app_clinic() and member_id=app_member() and app_role()='doctor');
create policy change on prescriptions for update to curiecare_app using (clinic_id=app_clinic() and app_role()='doctor');
create policy mine on templates to curiecare_app using (member_id=app_member());
create policy see on grants for select to curiecare_app using (clinic_id=app_clinic() or person_id in (select my_people()));
-- A clinic can only ask. Only the patient can turn asking into permission.
create policy ask on grants for insert to curiecare_app with check (clinic_id=app_clinic() and status='asked' and app_role()='doctor');
create policy answer on grants for update to curiecare_app using (person_id in (select my_people()));
create policy see on looks for select to curiecare_app using (person_id in (select my_people()));
create policy see on audit for select to curiecare_app using (clinic_id=app_clinic());
create policy add on audit for insert to curiecare_app with check (clinic_id=app_clinic() or app_role()='owner');
create policy see on views for select to curiecare_app using (clinic_id=app_clinic());
create policy add on views for insert to curiecare_app with check (clinic_id=app_clinic());
create policy see on appointments for select to curiecare_app using (clinic_id=app_clinic() or patient_id in (select my_files()));
create policy add on appointments for insert to curiecare_app with check (clinic_id=app_clinic() or (patient_id in (select my_files()) and status='asked'));
create policy change on appointments for update to curiecare_app using (clinic_id=app_clinic() or patient_id in (select my_files())) with check (clinic_id=app_clinic() or status='cancelled');
create policy see on documents for select to curiecare_app using (clinic_id=app_clinic() or patient_id in (select my_files()) or person_id in (select my_people()));
create policy add on documents for insert to curiecare_app with check (clinic_id=app_clinic() or person_id in (select my_people()));
create policy change on documents for update to curiecare_app using (clinic_id=app_clinic() or person_id in (select my_people()));
create policy see on results for select to curiecare_app using (clinic_id=app_clinic() or patient_id in (select my_files()));
create policy add on results for insert to curiecare_app with check (clinic_id=app_clinic());

-- Only the owner account can mark a doctor as verified. A clinic cannot do it for itself.
create function keep_verified() returns trigger language plpgsql as $$ begin
  if new.status='verified' and old.status<>'verified' and app_role() not in ('owner','') then raise exception 'Only the owner can verify a doctor'; end if; return new; end $$;
create trigger keep_verified before update on members for each row execute function keep_verified();
