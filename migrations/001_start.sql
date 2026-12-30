create table users(
  id uuid primary key default gen_random_uuid(), name text not null, login text unique not null, pass text not null, owner boolean not null default false,
  demo_id uuid, created_at timestamptz not null default now(), seen_at timestamptz);
create table sessions(id text primary key, user_id uuid not null references users on delete cascade, expires_at timestamptz not null);
create table attempts(key text not null, at timestamptz not null default now());
create index on attempts(key, at);
create table settings(key text primary key, value text not null);
create table clinics(
  id uuid primary key default gen_random_uuid(), name text not null, address text not null default '', phone text not null default '', fee numeric(10,2) not null default 0,
  paper text not null default 'a4' check(paper in ('a4','a5')), hindi boolean not null default true, demo_id uuid, created_at timestamptz not null default now());
create table members(
  id uuid primary key default gen_random_uuid(), clinic_id uuid not null references clinics on delete cascade, user_id uuid not null unique references users on delete cascade,
  role text not null check(role in ('doctor','desk')), admin boolean not null default false, active boolean not null default true,
  qualification text not null default '', reg_no text not null default '', council text not null default '',
  status text not null default 'pending' check(status in ('pending','verified','refused')), status_note text not null default '', status_at timestamptz, created_at timestamptz not null default now());
create index on members(clinic_id);
create table people(
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users on delete cascade, name text not null, relation text not null default 'Me', created_at timestamptz not null default now());
create table patients(
  id uuid primary key default gen_random_uuid(), clinic_id uuid not null references clinics on delete cascade, number int not null, name text not null,
  sex text not null check(sex in ('Female','Male','Other')), born date not null, phone text not null default '', guardian text not null default '',
  allergies text not null default '', conditions text not null default '', consent_on date not null, person_id uuid references people on delete set null,
  archived boolean not null default false, created_at timestamptz not null default now(), unique(clinic_id, number));
create index on patients(person_id);
create table links(
  id text primary key, kind text not null check(kind in ('invite','reset','patient')), clinic_id uuid references clinics on delete cascade, user_id uuid references users on delete cascade,
  patient_id uuid references patients on delete cascade, rx_id uuid, role text, used_at timestamptz, expires_at timestamptz not null);
create table visits(
  id uuid primary key default gen_random_uuid(), clinic_id uuid not null references clinics on delete cascade, patient_id uuid not null references patients on delete cascade,
  date date not null, token int not null, reason text not null default '', status text not null default 'waiting' check(status in ('waiting','inside','done','left')),
  vitals jsonb not null default '{}', fee numeric(10,2) not null default 0, paid numeric(10,2) not null default 0, mode text not null default '', unique(clinic_id, date, token));
create index on visits(patient_id, date desc);
create table prescriptions(
  id uuid primary key, clinic_id uuid not null references clinics on delete cascade, patient_id uuid not null references patients on delete cascade, member_id uuid not null references members,
  code text unique not null, date date not null, head jsonb not null, vitals jsonb not null, complaints text not null, diagnosis text not null, meds jsonb not null, tests text not null, advice text not null,
  follow_up date, warnings jsonb not null default '[]', replaces uuid references prescriptions, issued_at timestamptz not null default now(),
  status text not null default 'issued' check(status in ('issued','replaced','cancelled')), reason text not null default '');
create index on prescriptions(patient_id, date desc);
create index on prescriptions(clinic_id, date desc);
-- Once issued, what the doctor wrote can never change. Corrections make a new prescription.
create function keep_prescription() returns trigger language plpgsql as $$ begin
  if (to_jsonb(new) - 'status' - 'reason') is distinct from (to_jsonb(old) - 'status' - 'reason') or old.status <> 'issued' then raise exception 'An issued prescription cannot be changed'; end if;
  return new; end $$;
create trigger keep_prescription before update on prescriptions for each row execute function keep_prescription();
create table templates(id uuid primary key default gen_random_uuid(), member_id uuid not null references members on delete cascade, name text not null, body jsonb not null, unique(member_id, name));
create table grants(
  id uuid primary key default gen_random_uuid(), person_id uuid not null references people on delete cascade, clinic_id uuid not null references clinics on delete cascade, patient_id uuid not null references patients on delete cascade,
  status text not null check(status in ('asked','active','refused','ended')), asked_by text not null default '', everything boolean not null default false, created_at timestamptz not null default now(), expires_at timestamptz);
create index on grants(patient_id);
create index on grants(person_id);
create table share_codes(id text primary key, person_id uuid not null references people on delete cascade, days int not null, everything boolean not null, expires_at timestamptz not null);
create table looks(id bigint generated always as identity primary key, person_id uuid not null references people on delete cascade, who text not null, clinic text not null, at timestamptz not null default now());
create table audit(id bigint generated always as identity primary key, clinic_id uuid references clinics on delete cascade, at timestamptz not null default now(), who text not null, what text not null);
create index on audit(clinic_id, id desc);
