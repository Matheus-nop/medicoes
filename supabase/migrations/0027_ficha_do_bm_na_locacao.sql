set search_path = medicoes, public;

-- =====================================================================
-- 0027: a ficha do BM de manutenção dentro da medição de locação
-- (idempotente; rode depois da 0026)
-- =====================================================================
--
-- O BM de manutenção acha a sua base no cadastro pelo nome e pelo cliente do
-- Sisloc. Quando acha a errada — ou nenhuma —, o time escolhe a ficha certa
-- na medição, e a escolha fica aqui, no BM incluído: `base_id`. Vazio, vale a
-- que o nome acha (`acharFicha`, lib/medicoes/bases.ts). O BM em si não muda:
-- ele pode estar fechado, e a escolha é da medição, não do papel do BM.
--
-- Até aqui `locacao_manutencoes` não se alterava (só incluir e tirar). Agora
-- se altera a ficha — só ela, só pelo faturamento e pela diretoria, e só com
-- a medição aberta (a `locacao_aberta()` da 0025).
-- =====================================================================

alter table locacao_manutencoes add column if not exists base_id bigint references bases(id) on delete set null;

drop policy if exists troca_ficha_do_bm on locacao_manutencoes;
create policy troca_ficha_do_bm on locacao_manutencoes
  for update using (meu_papel() in ('faturamento', 'diretoria'))
  with check (meu_papel() in ('faturamento', 'diretoria'));
drop policy if exists bm_em_medicao_aberta_muda on locacao_manutencoes;
create policy bm_em_medicao_aberta_muda on locacao_manutencoes as restrictive
  for update using (locacao_aberta(medicao_id)) with check (locacao_aberta(medicao_id));

-- Só a coluna da ficha: o resto do BM incluído continua sem se reescrever.
revoke update on locacao_manutencoes from authenticated;
grant update (base_id) on locacao_manutencoes to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Conferência — toda linha tem de dizer `✓ ok`
-- ---------------------------------------------------------------------
select ordem, o_que, situacao from (
  select 1 as ordem, 'o BM incluído guarda a ficha' as o_que,
         case when exists (select 1 from information_schema.columns where table_schema = 'medicoes'
                            and table_name = 'locacao_manutencoes' and column_name = 'base_id')
              then '✓ ok' else '!! faltou a coluna' end as situacao
  union all
  select 2, 'só a ficha se altera',
         case when exists (select 1 from information_schema.column_privileges where table_schema = 'medicoes'
                            and table_name = 'locacao_manutencoes' and grantee = 'authenticated'
                            and privilege_type = 'UPDATE' and column_name = 'base_id')
               and not exists (select 1 from information_schema.column_privileges where table_schema = 'medicoes'
                                and table_name = 'locacao_manutencoes' and grantee = 'authenticated'
                                and privilege_type = 'UPDATE' and column_name <> 'base_id')
              then '✓ ok' else '!! confira o grant de update' end
  union all
  select 3, 'só o faturamento e a diretoria, em medição aberta',
         case when exists (select 1 from pg_policies where schemaname = 'medicoes' and tablename = 'locacao_manutencoes'
                            and policyname = 'troca_ficha_do_bm' and qual like '%faturamento%' and qual not like '%orcamento%')
               and exists (select 1 from pg_policies where schemaname = 'medicoes' and tablename = 'locacao_manutencoes'
                            and policyname = 'bm_em_medicao_aberta_muda' and permissive = 'RESTRICTIVE')
              then '✓ ok' else '!! confira as policies' end
) c
order by ordem;
