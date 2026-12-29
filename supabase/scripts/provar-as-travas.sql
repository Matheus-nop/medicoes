-- ═════════════════════════════════════════════════════════════
-- Provar as travas de medições (0001 a 0011)
-- ═════════════════════════════════════════════════════════════
--
-- Sem nenhum `do $$`: cada trecho é curto e se cola sozinho.
--
-- PARTE 1 — as travas estão configuradas? É a conferência do fim da 0002;
--   rode de novo depois de qualquer migração que encoste nas medições.
--
-- PARTE 2 — o Postgres as aplica, com sessão de gente de verdade. Cole UM
--   trecho, rode, veja o resultado, apague, cole o próximo. Todos terminam em
--   `rollback`: nada fica.
--
-- ATENÇÃO À DIFERENÇA DE SINTOMA NO TRECHO 3
--
-- Quando a trava está no `using` de um `update` ou `delete`, o Postgres NÃO dá
-- erro: não vê a linha e afeta zero linhas. O esperado é `UPDATE 0` /
-- `DELETE 0`. É por isso que `app/(sistema)/acoes.ts` confere se
-- voltou linha depois de gravar.
--
-- Os trechos usam a primeira pessoa de faturamento e a primeira da diretoria.
-- Sem ninguém de faturamento cadastrado eles falham com "null value" em vez
-- da trava.
--
-- Rodado antes da entrega num Postgres 16 com auth simulada: todos os trechos
-- deram o resultado esperado.


-- ═════════════════════════════════════════════════════════════
-- PARTE 1
-- ═════════════════════════════════════════════════════════════

select ordem, o_que, situacao from (
  select 1 as ordem, 'RLS ligada nas tres tabelas' as o_que,
         case when (select count(*) from pg_tables
                     where schemaname = 'medicoes' and rowsecurity
                       and tablename in ('boletins','boletim_oms','boletim_andamentos')) = 3
              then '✓ ok' else '!! alguma ficou sem RLS' end as situacao
  union all
  select 2, 'a mesma OM nao entra em dois boletins',
         case when exists (select 1 from pg_constraint where conname = 'boletim_om_uma_vez')
              then '✓ ok' else '!! faltou a constraint' end
  union all
  select 3, 'OM so muda com o boletim aberto (3 policies)',
         case when (select count(*) from pg_policies
                     where schemaname = 'medicoes' and tablename = 'boletim_oms'
                       and cmd in ('INSERT','UPDATE','DELETE')
                       and coalesce(qual, '') || coalesce(with_check, '') like '%boletim_andamentos%') = 3
              then '✓ ok' else '!! da para mexer em OM de boletim fechado' end
  union all
  select 4, 'andamento e append-only (sem policy nem grant de update/delete)',
         case when (select count(*) from pg_policies
                     where schemaname = 'medicoes' and tablename = 'boletim_andamentos'
                       and cmd in ('UPDATE','DELETE')) = 0
               and (select count(*) from information_schema.table_privileges
                     where table_schema = 'medicoes' and grantee = 'authenticated'
                       and table_name = 'boletim_andamentos'
                       and privilege_type in ('UPDATE','DELETE')) = 0
              then '✓ ok' else '!! da para reescrever a historia do boletim' end
  union all
  select 5, 'so a diretoria reabre (restritiva)',
         case when exists (select 1 from pg_policies where schemaname = 'medicoes'
                            and tablename = 'boletim_andamentos'
                            and policyname = 'so_diretoria_reabre'
                            and permissive = 'RESTRICTIVE')
              then '✓ ok' else '!! a trava nao e restritiva' end
  union all
  select 6, 'ninguem assina no lugar de outro',
         case when (select count(*) from pg_policies
                     where schemaname = 'medicoes'
                       and tablename in ('boletins','boletim_oms','boletim_andamentos')
                       and cmd = 'INSERT' and permissive = 'PERMISSIVE'
                       and with_check like '%auth.uid()%') = 3
              then '✓ ok' else '!! da para assinar no lugar de outro' end
) r order by ordem;


-- ═════════════════════════════════════════════════════════════
-- PARTE 2
-- ═════════════════════════════════════════════════════════════

-- ── 1. A mesma OM em dois boletins ───────────────────────────
-- Esperado: ERROR 23505 (duplicate key ... "boletim_om_uma_vez")
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA A', auth.uid());
insert into medicoes.boletim_oms (boletim_id, om, incluido_por)
  values ((select max(id) from medicoes.boletins), '999001', auth.uid());
insert into medicoes.boletins (cliente, criado_por) values ('PROVA B', auth.uid());
insert into medicoes.boletim_oms (boletim_id, om, incluido_por)
  values ((select max(id) from medicoes.boletins), '999001', auth.uid());
rollback;
*/


-- ── 2. OM não entra em boletim fechado ───────────────────────
-- Esperado: ERROR 42501 (new row violates row-level security policy for
-- table "boletim_oms")
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'fechado', auth.uid());
insert into medicoes.boletim_oms (boletim_id, om, incluido_por)
  values ((select max(id) from medicoes.boletins), '999002', auth.uid());
rollback;
*/


-- ── 3. OM de boletim fechado não muda nem sai ────────────────
-- Esperado: UPDATE 0 e DELETE 0 (zero linhas, sem erro — ver o topo)
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
insert into medicoes.boletim_oms (boletim_id, om, valor, incluido_por)
  values ((select max(id) from medicoes.boletins), '999003', 10, auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'fechado', auth.uid());
update medicoes.boletim_oms set valor = 999 where om = '999003' returning id;
delete from medicoes.boletim_oms where om = '999003' returning id;
rollback;
*/


-- ── 4. Faturamento não reabre ────────────────────────────────
-- Esperado: ERROR 42501 (... policy "so_diretoria_reabre")
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'fechado', auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'aberto', auth.uid());
rollback;
*/


-- ── 5. Ninguém assina no lugar de outro ──────────────────────
-- Esperado: ERROR 42501. Faturamento tenta marcar como enviado em nome da diretoria.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'fechado',
          (select p.id from medicoes.perfis p where p.papel = 'diretoria' order by p.id limit 1));
rollback;
*/


-- ── 6. Nem a diretoria reescreve andamento ────────────────────────
-- Esperado: ERROR 42501 (permission denied for table boletim_andamentos)
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'diretoria' order by p.id limit 1))::text, true);
set local role authenticated;
update medicoes.boletim_andamentos set situacao = 'aberto';
rollback;
*/


-- ── 7. Gestor reabre, e o valor volta a mudar ────────────────
-- Esperado: SEM erro, e o update devolve 1 linha. É a prova de que a trava
-- não trava demais.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'diretoria' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
insert into medicoes.boletim_oms (boletim_id, om, valor, incluido_por)
  values ((select max(id) from medicoes.boletins), '999007', 10, auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'fechado', auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem, observacao)
  values ((select max(id) from medicoes.boletins), 'aberto', auth.uid(), 'prova');
update medicoes.boletim_oms set valor = 20, fonte = 'manual' where om = '999007' returning id;
rollback;
*/


-- ── 8. Recibo e dados do cliente também congelam ─────
-- Esperado: UPDATE 0 nas duas (zero linhas, sem erro — ver o topo). As
-- colunas não têm policy própria: é a das OMs que as segura.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
insert into medicoes.boletim_oms (boletim_id, om, valor, incluido_por)
  values ((select max(id) from medicoes.boletins), '999008', 10, auth.uid());
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem)
  values ((select max(id) from medicoes.boletins), 'fechado', auth.uid());
update medicoes.boletim_oms set recibo_entrega = '033923' where om = '999008' returning id;
update medicoes.boletins set contato = 'mexido'
 where id = (select max(id) from medicoes.boletins) returning id;
rollback;
*/


-- ── 9. Quem tem login no grupo e não tem perfil aqui não vê nada ──
-- Esperado: 0, 0 e papel vazio. Troque o e-mail pelo de alguém do galpão.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select id::text from auth.users where email = 'alguem-do-galpao@exemplo.com'))::text, true);
set local role authenticated;
select (select count(*) from medicoes.boletins_atual) as boletins,
       (select count(*) from medicoes.os_com_oms()) as os,
       medicoes.meu_papel() as papel;
rollback;
*/


-- ── 10. Ninguém se dá acesso sozinho ─────────────────────────
-- Esperado: ERROR 42501 no insert e UPDATE 0 no update.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
update medicoes.perfis set papel = 'diretoria' where id = auth.uid() returning id;
insert into medicoes.perfis (id, nome, papel)
values ((select id from auth.users where id not in (select id from medicoes.perfis) limit 1), 'x', 'diretoria');
rollback;
*/


-- ── 11. As leituras dos outros apps não abrem as tabelas de lá ──
-- Esperado: a primeira devolve linhas (patrimônio e os três números); a
-- segunda, ERROR 42501 (permission denied for schema estoque).
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
select * from medicoes.os_com_oms() limit 5;
select count(*) from estoque.ordens_servico;
rollback;
*/


-- ── 12. OM de boletim aberto não se fatura (0004) ───────────
-- Esperado: ERROR 42501 (new row violates row-level security policy for
-- table "om_faturadas"). Precisa de um boletim ABERTO com ao menos uma OM.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.om_faturadas (boletim_om_id)
select i.id from medicoes.boletim_oms i
join medicoes.boletim_situacao s on s.boletim_id = i.boletim_id
where s.situacao = 'aberto' limit 1;
rollback;
*/


-- ── 13. Valor do controle não se reescreve nem se apaga (0005) ──
-- Esperado: o primeiro insert passa (INSERT 0 1); o segundo, assinado em
-- nome de outro, ERROR 42501; o update e o delete, ERROR 42501 (permission
-- denied for table controle_valores). Rode depois da semente da planilha.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, medido, faturado)
select max(p.id), min(r.id), 'locacao', 10, 5
from medicoes.controle_periodos p, medicoes.controle_regioes r;
savepoint a;
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, quem)
select max(p.id), min(r.id), 'locacao', (select id from auth.users where id <> auth.uid() limit 1)
from medicoes.controle_periodos p, medicoes.controle_regioes r;
rollback to a;
savepoint b; update medicoes.controle_valores set medido = 0; rollback to b;
delete from medicoes.controle_valores;
rollback;
*/


-- ═════════════════════════════════════════════════════════════
-- DA 0007 EM DIANTE
-- ═════════════════════════════════════════════════════════════

-- ── 14. Faturamento não lança recebimento (0007) ─────────────
-- Esperado: ERROR 42501 (... policy for table "controle_recebimentos").
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.controle_recebimentos (periodo_id, regiao_id, categoria, recebido)
select max(p.id), min(r.id), 'locacao', 10
from medicoes.controle_periodos p, medicoes.controle_regioes r;
rollback;
*/


-- ── 15. Recebimento também não se reescreve (0007) ───────────
-- Esperado: ERROR 42501 (permission denied for table controle_recebimentos),
-- mesmo para a diretoria.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'diretoria' order by p.id limit 1))::text, true);
set local role authenticated;
update medicoes.controle_recebimentos set recebido = 0;
rollback;
*/


-- ── 16. Só a diretoria apaga base do cadastro (0010) ─────────
-- Esperado: DELETE 0 (zero linhas, sem erro — ver o topo).
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
delete from medicoes.bases returning id;
rollback;
*/


-- ── 17. O orçamento não lança no controle (0011) ─────────────
-- Esperado: ERROR 42501 (... policy for table "controle_valores"). Precisa
-- de alguém com papel de orçamento.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, medido, faturado)
select max(p.id), min(r.id), 'locacao', 10, 5
from medicoes.controle_periodos p, medicoes.controle_regioes r;
rollback;
*/


-- ── 18. O financeiro não abre boletim nem mexe no cadastro (0011) ──
-- Esperado: ERROR 42501 no insert do boletim; UPDATE 0 na base. Precisa de
-- alguém com papel de financeiro.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'financeiro' order by p.id limit 1))::text, true);
set local role authenticated;
savepoint a;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid());
rollback to a;
update medicoes.bases set responsavel = 'mexido' returning id;
rollback;
*/


-- ── 19. A trava do time não trava demais (0011) ──────────────
-- Esperado: SEM erro. O orçamento abre boletim e inclui OM; o faturamento
-- lança no controle e lê o boletim. Os dois inserts devolvem 1 linha.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, criado_por) values ('PROVA', auth.uid()) returning id;
insert into medicoes.boletim_oms (boletim_id, om, incluido_por)
  values ((select max(id) from medicoes.boletins), '999019', auth.uid()) returning id;
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, medido, faturado)
select max(p.id), min(r.id), 'locacao', 10, 5
from medicoes.controle_periodos p, medicoes.controle_regioes r returning id;
select count(*) as boletins_que_o_faturamento_le from medicoes.boletins;
rollback;
*/


-- ── 20. Juntar nomes é do time do boletim, e não se reescreve (0012) ──
-- Esperado: o insert do orçamento passa (INSERT 0 1); o do financeiro,
-- ERROR 42501; o update, ERROR 42501 (permission denied); e o delete do
-- financeiro, DELETE 0. Precisa de alguém de orçamento e de financeiro.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.vinculos_de_cliente (nome, cliente) values ('PROVA SISLOC S.A', 'PROVA / CONTROLE');
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'financeiro' order by p.id limit 1))::text, true);
set local role authenticated;
savepoint a;
insert into medicoes.vinculos_de_cliente (nome, cliente) values ('OUTRA S.A', 'PROVA / CONTROLE');
rollback to a;
savepoint b;
update medicoes.vinculos_de_cliente set cliente = 'mexido';
rollback to b;
delete from medicoes.vinculos_de_cliente where nome = 'PROVA SISLOC S.A' returning id;
rollback;
*/


-- ── 21. Contrato é do faturamento, e aditivo não se reescreve (0013) ──
-- Esperado: o contrato e o aditivo do faturamento passam (INSERT 0 1 nos
-- dois); o contrato do orçamento, ERROR 42501; o update no aditivo, ERROR
-- 42501 (permission denied); o delete do faturamento, DELETE 0 no aditivo e
-- no contrato (só a diretoria apaga). Precisa de alguém de orçamento.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.contratos (numero, cliente, vigencia_inicio, vigencia_fim, valor)
values ('PROVA-21', 'PROVA', '2026-01-01', '2026-12-31', 1000);
insert into medicoes.contrato_aditivos (contrato_id, tipo, data, nova_vigencia_fim)
select id, 'prorrogacao', '2026-12-01', '2027-12-31' from medicoes.contratos where numero = 'PROVA-21';
savepoint a;
update medicoes.contrato_aditivos set nova_vigencia_fim = '2030-01-01';
rollback to a;
delete from medicoes.contrato_aditivos returning id;
delete from medicoes.contratos returning id;
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.contratos (numero, cliente, vigencia_inicio, vigencia_fim)
values ('PROVA-21B', 'PROVA', '2026-01-01', '2026-12-31');
rollback;
*/


-- ── 22. O relatório de manutenção: quem lança grava, em nome dele, e versão não se reescreve (0021) ──
-- Esperado: o relatório e a versão do orçamento passam (INSERT 0 1 nos dois);
-- a versão em nome de outra pessoa, ERROR 42501; o update na versão, ERROR
-- 42501 (permission denied); o delete, ERROR 42501; e o financeiro, que lê,
-- não grava: ERROR 42501. Precisa de alguém de orçamento e de financeiro.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.relatorios_de_manutencao (om) values ('999022');
insert into medicoes.relatorio_de_manutencao_versoes (relatorio_id, dados)
select id, '{"diagnostico": "prova"}'::jsonb from medicoes.relatorios_de_manutencao where om = '999022';
savepoint a;
insert into medicoes.relatorio_de_manutencao_versoes (relatorio_id, dados, gravado_por)
select r.id, '{}'::jsonb, (select p.id from medicoes.perfis p where p.papel = 'diretoria' order by p.id limit 1)
from medicoes.relatorios_de_manutencao r where r.om = '999022';
rollback to a;
savepoint b;
update medicoes.relatorio_de_manutencao_versoes set dados = '{"mexido": true}'::jsonb;
rollback to b;
savepoint c;
delete from medicoes.relatorio_de_manutencao_versoes;
rollback to c;
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'financeiro' order by p.id limit 1))::text, true);
set local role authenticated;
select count(*) as o_financeiro_le from medicoes.relatorios_de_manutencao_atuais;
insert into medicoes.relatorios_de_manutencao (om) values ('999023');
rollback;
*/


-- ── 23. A medição de locação: o faturamento importa, o orçamento só lê (0023) ──
-- Esperado: o faturamento abre a medição, importa o boletim e grava a linha
-- (INSERT 0 1 nos três); a medição em nome de outra pessoa, ERROR 42501; o
-- orçamento lê (a contagem sai) mas não grava: ERROR 42501; e apagar a
-- medição é só da diretoria: o DELETE do faturamento apaga 0 linhas.
-- Precisa de alguém de faturamento e de orçamento.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.locacao_medicoes (cliente, mes) values ('PROVA 23', '2099-01-01');
insert into medicoes.locacao_boletins (medicao_id, base_nome, entrega, periodo_inicio, periodo_fim, cod_docto)
select id, 'PROVA', 'PROVA - RUA X', '2099-01-01', '2099-01-31', '99923'
from medicoes.locacao_medicoes where cliente = 'PROVA 23';
insert into medicoes.locacao_itens (boletim_id, ordem, remessa, equipamento, inicio, fim, dias)
select id, 1, '999999-01', 'MARTELO', '2099-01-01', '2099-01-31', 31
from medicoes.locacao_boletins where cod_docto = '99923';
savepoint a;
insert into medicoes.locacao_medicoes (cliente, mes, criado_por)
values ('PROVA 23B', '2099-01-01', (select p.id from medicoes.perfis p where p.papel = 'diretoria' order by p.id limit 1));
rollback to a;
delete from medicoes.locacao_medicoes where cliente = 'PROVA 23';
select count(*) as a_medicao_continua from medicoes.locacao_medicoes where cliente = 'PROVA 23';
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
select count(*) as o_orcamento_le from medicoes.locacao_itens;
insert into medicoes.locacao_medicoes (cliente, mes) values ('PROVA 23C', '2099-02-01');
rollback;
*/


-- ── 24. Os BMs de manutenção na medição de locação (0024) ──
-- Esperado: o faturamento inclui um BM na medição (INSERT 0 1); em nome de
-- outra pessoa, ERROR 42501; o update, ERROR 42501 (permission denied); e o
-- orçamento lê mas não inclui: ERROR 42501. Precisa de um boletim qualquer,
-- de alguém de faturamento e de orçamento.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.locacao_medicoes (cliente, mes) values ('PROVA 24', '2099-01-01');
insert into medicoes.locacao_manutencoes (medicao_id, boletim_id)
select (select id from medicoes.locacao_medicoes where cliente = 'PROVA 24'), (select min(id) from medicoes.boletins);
savepoint a;
insert into medicoes.locacao_manutencoes (medicao_id, boletim_id, incluido_por)
select (select id from medicoes.locacao_medicoes where cliente = 'PROVA 24'), (select max(id) from medicoes.boletins),
       (select p.id from medicoes.perfis p where p.papel = 'diretoria' order by p.id limit 1);
rollback to a;
savepoint b;
update medicoes.locacao_manutencoes set arquivo = 'mexido';
rollback to b;
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
select count(*) as o_orcamento_le from medicoes.locacao_manutencoes;
insert into medicoes.locacao_manutencoes (medicao_id, boletim_id)
select (select id from medicoes.locacao_medicoes where cliente = 'PROVA 24'), (select max(id) from medicoes.boletins);
rollback;
*/


-- ── 25. A medição por superintendência, e a fechada que nada muda (0025) ──
-- Esperado, nesta ordem:
--   · o faturamento abre a do VCG e a do GRANDE DIÂMETRO no mesmo mês (INSERT 0 1
--     nas duas) e importa um boletim na do VCG (INSERT 0 1);
--   · a segunda do VCG no mesmo mês: ERROR 23505 (duplicate key);
--   · o faturamento fecha a do VCG (UPDATE 1);
--   · com ela fechada: o boletim novo, ERROR 42501; o BM, ERROR 42501; a linha
--     no boletim que já estava, ERROR 42501; tirar o boletim, DELETE 0;
--     reabrir pelo faturamento, UPDATE 0;
--   · a do GRANDE DIÂMETRO, aberta, continua recebendo (INSERT 0 1);
--   · a diretoria reabre (UPDATE 1).
-- Precisa de alguém de faturamento, da diretoria e de um boletim qualquer.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.locacao_medicoes (cliente, mes, superintendencia) values ('PROVA 25', '2099-01-01', 'VCG');
insert into medicoes.locacao_medicoes (cliente, mes, superintendencia) values ('PROVA 25', '2099-01-01', 'GRANDE DIÂMETRO');
insert into medicoes.locacao_boletins (medicao_id, base_nome, entrega, periodo_inicio, periodo_fim, cod_docto)
select id, 'PROVA', 'PROVA - RUA X', '2099-01-01', '2099-01-31', '99925'
from medicoes.locacao_medicoes where cliente = 'PROVA 25' and superintendencia = 'VCG';
savepoint a;
insert into medicoes.locacao_medicoes (cliente, mes, superintendencia) values ('PROVA 25', '2099-01-01', 'vcg');
rollback to a;
update medicoes.locacao_medicoes set fechada_em = now(), fechada_por = auth.uid()
where cliente = 'PROVA 25' and superintendencia = 'VCG';
savepoint b;
insert into medicoes.locacao_boletins (medicao_id, base_nome, entrega, periodo_inicio, periodo_fim, cod_docto)
select id, 'PROVA 2', 'PROVA 2 - RUA Y', '2099-01-01', '2099-01-31', '99926'
from medicoes.locacao_medicoes where cliente = 'PROVA 25' and superintendencia = 'VCG';
rollback to b;
savepoint c;
insert into medicoes.locacao_manutencoes (medicao_id, boletim_id)
select (select id from medicoes.locacao_medicoes where cliente = 'PROVA 25' and superintendencia = 'VCG'),
       (select min(id) from medicoes.boletins);
rollback to c;
savepoint d;
insert into medicoes.locacao_itens (boletim_id, ordem, remessa, equipamento, inicio, fim, dias)
select id, 1, '999999-01', 'MARTELO', '2099-01-01', '2099-01-31', 31
from medicoes.locacao_boletins where cod_docto = '99925';
rollback to d;
delete from medicoes.locacao_boletins where cod_docto = '99925';
update medicoes.locacao_medicoes set fechada_em = null
where cliente = 'PROVA 25' and superintendencia = 'VCG';
insert into medicoes.locacao_boletins (medicao_id, base_nome, entrega, periodo_inicio, periodo_fim, cod_docto)
select id, 'PROVA 3', 'PROVA 3 - RUA Z', '2099-01-01', '2099-01-31', '99927'
from medicoes.locacao_medicoes where cliente = 'PROVA 25' and superintendencia = 'GRANDE DIÂMETRO';
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'diretoria' order by p.id limit 1))::text, true);
set local role authenticated;
update medicoes.locacao_medicoes set fechada_em = null, fechada_por = null
where cliente = 'PROVA 25' and superintendencia = 'VCG';
rollback;
*/


-- ── 26. Descontos e acréscimos da medição de locação (0026) ──
-- Esperado, nesta ordem: o faturamento lança um desconto em R$ e um acréscimo
-- em % (INSERT 0 1 nos dois); em nome de outra pessoa, ERROR 42501; 150%,
-- ERROR 23514 (check); valor zero, ERROR 23514; com a medição fechada, o
-- ajuste novo, ERROR 42501, e tirar o que estava, DELETE 0; e o orçamento lê
-- (a contagem sai) mas não lança: ERROR 42501.
-- Precisa de alguém de faturamento, da diretoria e de orçamento.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.locacao_medicoes (cliente, mes, superintendencia) values ('PROVA 26', '2099-01-01', 'VCG');
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor)
select id, 'desconto', 'dias parados', 'valor', 150 from medicoes.locacao_medicoes where cliente = 'PROVA 26';
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor)
select id, 'acrescimo', 'frete', 'percentual', 5 from medicoes.locacao_medicoes where cliente = 'PROVA 26';
savepoint a;
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor, criado_por)
select id, 'desconto', 'em nome de outro', 'valor', 10,
       (select p.id from medicoes.perfis p where p.papel = 'diretoria' order by p.id limit 1)
from medicoes.locacao_medicoes where cliente = 'PROVA 26';
rollback to a;
savepoint b;
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor)
select id, 'desconto', 'demais', 'percentual', 150 from medicoes.locacao_medicoes where cliente = 'PROVA 26';
rollback to b;
savepoint c;
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor)
select id, 'desconto', 'zero', 'valor', 0 from medicoes.locacao_medicoes where cliente = 'PROVA 26';
rollback to c;
update medicoes.locacao_medicoes set fechada_em = now(), fechada_por = auth.uid() where cliente = 'PROVA 26';
savepoint d;
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor)
select id, 'desconto', 'depois de fechada', 'valor', 10 from medicoes.locacao_medicoes where cliente = 'PROVA 26';
rollback to d;
delete from medicoes.locacao_ajustes where descricao = 'dias parados';
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
select count(*) as o_orcamento_le from medicoes.locacao_ajustes;
insert into medicoes.locacao_ajustes (medicao_id, tipo, descricao, forma, valor)
select id, 'desconto', 'do orçamento', 'valor', 10 from medicoes.locacao_medicoes where cliente = 'PROVA 26';
rollback;
*/


-- ── 27. A ficha do BM na medição de locação (0027) ──
-- Esperado, nesta ordem: o faturamento inclui o BM (INSERT 0 1) e troca a
-- ficha dele (UPDATE 1); trocar o arquivo, ERROR 42501 (permission denied:
-- só a ficha se altera); com a medição fechada, trocar a ficha, UPDATE 0; e o
-- orçamento não troca: UPDATE 0. Precisa de um boletim e de uma base
-- quaisquer, e de alguém de faturamento e de orçamento.
/*
begin;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.locacao_medicoes (cliente, mes, superintendencia) values ('PROVA 27', '2099-01-01', 'VCG');
insert into medicoes.locacao_manutencoes (medicao_id, boletim_id)
select (select id from medicoes.locacao_medicoes where cliente = 'PROVA 27'), (select min(id) from medicoes.boletins);
update medicoes.locacao_manutencoes set base_id = (select min(id) from medicoes.bases)
where medicao_id = (select id from medicoes.locacao_medicoes where cliente = 'PROVA 27');
savepoint a;
update medicoes.locacao_manutencoes set arquivo = 'mexido'
where medicao_id = (select id from medicoes.locacao_medicoes where cliente = 'PROVA 27');
rollback to a;
update medicoes.locacao_medicoes set fechada_em = now(), fechada_por = auth.uid() where cliente = 'PROVA 27';
update medicoes.locacao_manutencoes set base_id = null
where medicao_id = (select id from medicoes.locacao_medicoes where cliente = 'PROVA 27');
reset role;
select set_config('request.jwt.claims', json_build_object('sub',
  (select p.id::text from medicoes.perfis p
    where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
update medicoes.locacao_manutencoes set base_id = null
where medicao_id = (select id from medicoes.locacao_medicoes where cliente = 'PROVA 27');
rollback;
*/


-- ── 28. Excluir o BM aberto por engano (a regra da 0002, agora com OMs) ──
-- Esperado, nesta ordem: o orçamento abre dois BMs com uma OM cada (INSERT 0 2
-- nos dois); o B fica fechado; o faturamento, que não abriu, apaga o A:
-- DELETE 0; quem abriu apaga o A (DELETE 1) e não apaga o B, fechado
-- (DELETE 0); a OM do A fica livre (0) e só sobra o B (1).
-- Precisa de alguém de orçamento e de faturamento.
/*
begin;
-- orçamento abre dois BMs com OM
select set_config('request.jwt.claims', json_build_object('sub', (select p.id::text from medicoes.perfis p where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.boletins (cliente, base) values ('PROVA APAGA', 'BASE A'), ('PROVA APAGA', 'BASE B');
insert into medicoes.boletim_oms (boletim_id, om) select id, case when base = 'BASE A' then '9990001' else '9990002' end from medicoes.boletins where cliente = 'PROVA APAGA';
reset role;
-- o B fica fechado (andamento direto, como dono da tabela)
insert into medicoes.boletim_andamentos (boletim_id, situacao, quem) select id, 'fechado', (select p.id from medicoes.perfis p where p.papel='orcamento' limit 1) from medicoes.boletins where cliente = 'PROVA APAGA' and base = 'BASE B';
-- faturamento (não abriu) tenta apagar o A
select set_config('request.jwt.claims', json_build_object('sub', (select p.id::text from medicoes.perfis p where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
delete from medicoes.boletins where cliente = 'PROVA APAGA' and base = 'BASE A';
reset role;
-- quem abriu apaga o A (aberto) e tenta o B (fechado)
select set_config('request.jwt.claims', json_build_object('sub', (select p.id::text from medicoes.perfis p where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
delete from medicoes.boletins where cliente = 'PROVA APAGA' and base = 'BASE A';
delete from medicoes.boletins where cliente = 'PROVA APAGA' and base = 'BASE B';
reset role;
select (select count(*) from medicoes.boletim_oms where om = '9990001') as om_do_a_livre_se_0,
       (select count(*) from medicoes.boletins where cliente = 'PROVA APAGA') as sobrou_so_o_fechado;
rollback;
*/


-- ── 29. A região do controle encerrada (0028) ──
-- Esperado, nesta ordem: o faturamento cria a região (INSERT 0 1) e a encerra
-- em novembro (UPDATE 1); encerrar no dia 15, ERROR 23514 (check: só dia 1º);
-- apagar a região, ERROR 42501 (permission denied: o histórico fica); e o
-- orçamento não reabre: UPDATE 0, e ela continua encerrada em 2099-11-01.
-- Precisa de alguém de faturamento e de orçamento.
/*
begin;
-- o faturamento cria a região e a encerra; o orçamento tenta reabrir; data fora do dia 1º
select set_config('request.jwt.claims', json_build_object('sub', (select p.id::text from medicoes.perfis p where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
insert into medicoes.controle_regioes (cliente, nome, ordem) values ('PROVA 29', 'INTERIOR', 1);
update medicoes.controle_regioes set encerrada_em = '2099-11-01' where cliente = 'PROVA 29';
savepoint a;
update medicoes.controle_regioes set encerrada_em = '2099-11-15' where cliente = 'PROVA 29';
rollback to a;
savepoint b;
delete from medicoes.controle_regioes where cliente = 'PROVA 29';
rollback to b;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', (select p.id::text from medicoes.perfis p where p.ativo and p.papel = 'orcamento' order by p.id limit 1))::text, true);
set local role authenticated;
update medicoes.controle_regioes set encerrada_em = null where cliente = 'PROVA 29';
select encerrada_em as continua_encerrada from medicoes.controle_regioes where cliente = 'PROVA 29';
rollback;
*/


-- ── 30. A manutenção do controle vem dos boletins (0029) ──
-- Esperado, nesta ordem: o cliente de prova nasce com início em janeiro/2099
-- (INSERT 0 1, 0 1, 0 2); o faturamento lança a manutenção de dezembro/2098
-- (INSERT 0 1: antes do início ainda se digita) e a locação de janeiro
-- (INSERT 0 1); a manutenção de janeiro, ERROR 42501 (new row violates
-- row-level security policy "manutencao_vem_dos_boletins"); mudar o início
-- pela tela, ERROR 42501 (permission denied). No fim, 0 manutenção digitada
-- em janeiro e o início continua 2099-01-01.
-- Precisa de alguém de faturamento.
/*
begin;
-- um cliente de prova com início em janeiro/2099; dezembro/2098 ainda se digita
insert into medicoes.controle_regioes (cliente, nome, ordem) values ('PROVA 30', 'NORTE', 1);
insert into medicoes.controle_manutencao_inicio (cliente, mes) values ('PROVA 30', '2099-01-01');
insert into medicoes.controle_periodos (cliente, mes, rotulo) values ('PROVA 30', '2098-12-01', 'Dezembro 2098'), ('PROVA 30', '2099-01-01', 'Janeiro 2099');
select set_config('request.jwt.claims', json_build_object('sub', (select p.id::text from medicoes.perfis p where p.ativo and p.papel = 'faturamento' order by p.id limit 1))::text, true);
set local role authenticated;
-- dezembro: manutenção ainda se digita
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, medido, faturado, quem)
select p.id, r.id, 'manutencao', 100, 0, auth.uid() from medicoes.controle_periodos p join medicoes.controle_regioes r on r.cliente = p.cliente where p.cliente = 'PROVA 30' and p.mes = '2098-12-01';
-- janeiro: locação se digita
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, medido, faturado, quem)
select p.id, r.id, 'locacao', 100, 0, auth.uid() from medicoes.controle_periodos p join medicoes.controle_regioes r on r.cliente = p.cliente where p.cliente = 'PROVA 30' and p.mes = '2099-01-01';
-- janeiro: manutenção não
savepoint a;
insert into medicoes.controle_valores (periodo_id, regiao_id, categoria, medido, faturado, quem)
select p.id, r.id, 'manutencao', 100, 0, auth.uid() from medicoes.controle_periodos p join medicoes.controle_regioes r on r.cliente = p.cliente where p.cliente = 'PROVA 30' and p.mes = '2099-01-01';
rollback to a;
-- o início não se muda pela tela
savepoint b;
insert into medicoes.controle_manutencao_inicio (cliente, mes) values ('PROVA 30', '2099-06-01');
rollback to b;
reset role;
select (select count(*) from medicoes.controle_valores v join medicoes.controle_periodos p on p.id = v.periodo_id
         where p.cliente = 'PROVA 30' and v.categoria = 'manutencao' and p.mes = '2099-01-01') as manutencao_de_janeiro_0,
       (select mes from medicoes.controle_manutencao_inicio_atual where cliente = 'PROVA 30') as inicio_continua_2099_01;
rollback;
*/
