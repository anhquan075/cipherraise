create schema extensions; create schema vault; create schema net; create schema cron;
create table vault.decrypted_secrets(id uuid default gen_random_uuid(), name text, decrypted_secret text);
create view vault.secrets as select id,name from vault.decrypted_secrets;
create function vault.create_secret(a text,b text,c text default '') returns uuid language sql as $$ insert into vault.decrypted_secrets(name,decrypted_secret) values(b,a) returning id $$;
create function vault.update_secret(i uuid,s text) returns void language sql as $$ update vault.decrypted_secrets set decrypted_secret=s where id=i $$;
create function extensions.gen_random_bytes(n int) returns bytea language sql as $$ select decode(repeat('ab',n),'hex') $$;
create function extensions.hmac(a text,b text,c text) returns bytea language sql as $$ select '\x00'::bytea $$;
create function net.http_post(url text, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ select 1::bigint $$;
