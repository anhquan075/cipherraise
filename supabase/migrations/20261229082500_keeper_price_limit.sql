-- The keeper now watches more than one factory, each from its own block. `config.factory` and `config.from_block` are no
-- longer read; they stay so that a revert of the function still works.
create table keeper.factories (
  factory text primary key,
  from_block bigint not null
);
alter table keeper.factories enable row level security;
revoke all on keeper.factories from public, anon, authenticated, service_role;

alter table keeper.config alter column factory drop not null, alter column from_block drop not null;

insert into keeper.factories (factory, from_block) select factory, from_block from keeper.config;

-- price-v0.1.0 on BSC Testnet, from the block it was deployed in (apps/web/src/data/price-limit.json).
insert into keeper.factories (factory, from_block) values ('0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa', 151262841);
