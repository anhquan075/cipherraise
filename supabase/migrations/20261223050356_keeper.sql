-- State and schedule of the hosted keeper. The `keeper` schema is not exposed through the Supabase API.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema keeper;
revoke all on schema keeper from public, anon, authenticated;

create table keeper.config (
  only_row boolean primary key default true check (only_row),
  factory text not null,
  from_block bigint not null,
  paused boolean not null default false,
  lease_until timestamptz not null default now(),
  address text,
  low_gas boolean not null default true,
  last_pass_at timestamptz,
  last_error text
);

create table keeper.raises (
  launcher text primary key check (launcher ~ '^0x[0-9a-f]{40}$'),
  ignored boolean not null default false,
  note text,
  next_attempt_at timestamptz not null default now(),
  failures int not null default 0,
  finished boolean not null default false,
  last_error text
);

alter table keeper.config enable row level security;
alter table keeper.raises enable row level security;

-- The password between the schedule and the function. Generated here and never displayed.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'keeper_cron', 'Lets pg_cron call the keeper function');

create function keeper.tick() returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-keeper-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_cron')
    ),
    timeout_milliseconds := 140000
  );
$$;
revoke all on function keeper.tick() from public, anon, authenticated;
