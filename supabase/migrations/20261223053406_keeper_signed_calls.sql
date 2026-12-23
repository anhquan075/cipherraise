-- pg_net keeps each request, headers included, in a queue table that the platform lets the API roles read. So the secret
-- itself is never sent, only a signature over the current time that expires after two minutes.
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
select keeper.rotate_secret();
