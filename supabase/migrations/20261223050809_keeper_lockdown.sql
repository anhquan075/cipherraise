-- Second lock: Supabase's gateway wants a project token (verify_jwt) before the function runs. The token is stored by
-- hand as `keeper_gateway_token` (docs/keeper.md).
create or replace function keeper.tick() returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_gateway_token'),
      'x-keeper-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'keeper_cron')
    ),
    timeout_milliseconds := 140000
  );
$$;
revoke all on function keeper.tick() from public, anon, authenticated, service_role;
revoke all on all tables in schema keeper from public, anon, authenticated, service_role;

drop extension if exists pg_net;
create extension pg_net with schema extensions;

-- A new secret every month. The function notices within five minutes; passes in between are refused and retried.
create function keeper.rotate_secret() returns void language sql security definer set search_path = '' as $$
  select vault.update_secret(id, encode(extensions.gen_random_bytes(32), 'hex')) from vault.secrets where name = 'keeper_cron';
$$;
revoke all on function keeper.rotate_secret() from public, anon, authenticated, service_role;
