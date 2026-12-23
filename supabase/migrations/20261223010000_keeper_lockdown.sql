-- Two locks on the keeper function: Supabase's gateway wants a project token (verify_jwt), and the function wants the
-- current time signed with the vault secret. The token is stored by hand as `keeper_gateway_token` (docs/keeper.md).
-- pg_net keeps each request, headers included, in a queue table that the platform lets the API roles read. That is why
-- the secret itself is never sent, only a signature that expires after two minutes.
create or replace function keeper.tick() returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_gateway_token'),
      'x-keeper-time', t.now,
      'x-keeper-signature', encode(extensions.hmac(t.now, s.decrypted_secret, 'sha256'), 'hex')
    ),
    timeout_milliseconds := 140000
  )
  from (select floor(extract(epoch from clock_timestamp()))::bigint::text as now) t, vault.decrypted_secrets s
  where s.name = 'keeper_cron';
$$;
revoke all on function keeper.tick() from public, anon, authenticated, service_role;
revoke all on all tables in schema keeper from public, anon, authenticated, service_role;

drop extension if exists pg_net;
create extension pg_net with schema extensions;

-- A new secret every month. The function notices within five minutes; passes in between are refused and retried.
create or replace function keeper.rotate_secret() returns void language sql security definer set search_path = '' as $$
  select vault.update_secret(id, encode(extensions.gen_random_bytes(32), 'hex')) from vault.secrets where name = 'keeper_cron';
$$;
revoke all on function keeper.rotate_secret() from public, anon, authenticated, service_role;
