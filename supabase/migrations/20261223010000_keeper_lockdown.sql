-- Two locks on the keeper function: Supabase's gateway wants a project token (verify_jwt), and the function wants the
-- secret. The token is stored by hand as `keeper_gateway_token` (see docs/keeper.md).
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
