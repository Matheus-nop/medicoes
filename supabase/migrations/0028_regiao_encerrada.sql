set search_path = medicoes, public;

-- =====================================================================
-- 0028: a região do controle que deixou de existir
-- (idempotente; rode depois da 0027)
-- =====================================================================
--
-- A região do controle (INTERIOR, que não existe mais) não se apaga: os
-- valores lançados nela são append-only e contam no saldo, no painel e no
-- histórico de todos os meses em que ela existiu. Ela se ENCERRA a partir de
-- um mês: `encerrada_em`, o dia 1º do primeiro mês em que ela não se lança
-- mais. Do lançamento desse mês em diante ela some — a não ser que ainda
-- tenha saldo a faturar, que aí ela fica, marcada, até zerar
-- (`regioesDoLancamento`, lib/medicoes/controle.ts). Vazio, a região está
-- ativa; voltar a vazio é reabrir.
--
-- Quem encerra é quem lança o controle — o faturamento e a diretoria —, pela
-- policy de alterar região que já existe (a 0005 e a restritiva da 0011).
-- =====================================================================

alter table controle_regioes add column if not exists encerrada_em date
  check (encerrada_em is null or extract(day from encerrada_em) = 1);

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Conferência — toda linha tem de dizer `✓ ok`
-- ---------------------------------------------------------------------
select ordem, o_que, situacao from (
  select 1 as ordem, 'a região sabe desde quando está encerrada' as o_que,
         case when exists (select 1 from information_schema.columns where table_schema = 'medicoes'
                            and table_name = 'controle_regioes' and column_name = 'encerrada_em')
              then '✓ ok' else '!! faltou a coluna' end as situacao
  union all
  select 2, 'só o faturamento e a diretoria alteram região',
         case when exists (select 1 from pg_policies where schemaname = 'medicoes' and tablename = 'controle_regioes'
                            and cmd = 'UPDATE' and permissive = 'RESTRICTIVE'
                            and qual like '%faturamento%' and qual not like '%orcamento%')
              then '✓ ok' else '!! confira a policy restritiva da 0011' end
  union all
  select 3, 'região não se apaga (o histórico fica)',
         case when not exists (select 1 from information_schema.table_privileges where table_schema = 'medicoes'
                                and table_name = 'controle_regioes' and grantee = 'authenticated'
                                and privilege_type = 'DELETE')
              then '✓ ok' else '!! há delete em controle_regioes' end
) c
order by ordem;
