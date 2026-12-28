set search_path = medicoes, public;

-- =====================================================================
-- 0029: a manutenção do controle vem dos boletins
-- (idempotente; rode depois da 0028)
-- =====================================================================
--
-- Até aqui eram dois lançamentos do mesmo fato: o orçamento lançava a OM no
-- BM, e o faturamento digitava de novo a manutenção no controle. A partir do
-- MÊS DE INÍCIO de cada cliente (janeiro/2027 para todos), a manutenção do
-- controle deixa de ser digitada e passa a sair dos boletins. Locação e
-- indenização continuam digitadas.
--
-- MEDIDO: as OMs dos BMs fechados, enviados ou faturados, no período do mês
-- de referência do BM ("JANEIRO/2027" é o período Janeiro 2027), na região da
-- regional da base. BM reaberto sai do medido até fechar de novo.
--
-- FATURADO: a OM conta como faturada na data da nota — a de "Marcar
-- faturada" (`om_faturadas.faturada_em`) ou, sem ela, o dia em que o BM foi
-- marcado como faturado. E entra no período ANTERIOR ao mês da nota, como na
-- planilha: a nota de fevereiro entra na aba FEVEREIRO, que é a medição de
-- janeiro (a regra da 0016). Assim a medição de janeiro faturada em fevereiro
-- zera o saldo de janeiro, como a planilha fazia.
--
-- Só conta a nota marcada a partir do mês seguinte ao início (fevereiro/2027).
-- A marcada antes vai para dezembro/2026 ou antes, que continuam digitados —
-- por isso a regularização dos BMs antigos tem de acabar até 31/01/2027: a
-- marcada depois disso conta de novo o que dezembro já tinha digitado.
--
-- A REGIÃO: a regional da base no cadastro (pelo nome ou outro nome, sem o
-- "BASE" da frente), comparada pela chave com as regiões do controle do
-- cliente — o cliente pela ficha (o vínculo da 0012). Sem regional, vale a
-- região com o nome da própria base (a Rio+ tem uma região por base).
-- O BM que não acha região não entra: aparece no lançamento como fora.
--
-- O valor digitado de manutenção, do início em diante, não vale mais (a view
-- o ignora) e não se lança mais (policy restritiva abaixo).

-- ---------------------------------------------------------------------
-- 1. As chaves
-- ---------------------------------------------------------------------

-- O mês de "JANEIRO/2027", "Jan 2027", "MARÇO/2027". O mesmo que
-- `ordemDaReferencia` (lib/medicoes/arquivo.ts): as três primeiras letras.
create or replace function mes_da_referencia(ref text)
returns date language sql immutable
as $fn$
  select make_date(m[2]::int,
                   array_position(array['JAN','FEV','MAR','ABR','MAI','JUN',
                                        'JUL','AGO','SET','OUT','NOV','DEZ'], left(m[1], 3)),
                   1)
  from (select regexp_match(translate(upper(coalesce(ref, '')),
                                      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC'),
                            '([A-Z]+)\s*/?\s*([0-9]{4})') as m) x
  where m is not null
$fn$;

-- A chave da base sem o "BASE" da frente: `chaveDaBase` (lib/medicoes/bases.ts).
create or replace function chave_da_base(nome text)
returns text language sql immutable
as $fn$
  select regexp_replace(medicoes.chave_do_nome(nome), '^BASE ', '')
$fn$;

grant execute on function mes_da_referencia(text), chave_da_base(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. O mês de início, por cliente do controle
-- ---------------------------------------------------------------------

-- Append-only como o resto: o que vale é o último. Muda-se pelo SQL Editor
-- (não há policy de insert pela tela): é decisão de uma vez por cliente.
create table if not exists controle_manutencao_inicio (
  id       bigint generated always as identity primary key,
  cliente  text not null check (length(trim(cliente)) > 0),
  mes      date not null check (extract(day from mes) = 1),
  quem     uuid default auth.uid() references auth.users(id),
  em       timestamptz not null default now()
);

alter table controle_manutencao_inicio enable row level security;

drop policy if exists le_manutencao_inicio on controle_manutencao_inicio;
create policy le_manutencao_inicio on controle_manutencao_inicio
  for select using (e_usuario_ativo());

grant select on controle_manutencao_inicio to authenticated;
revoke insert, update, delete on controle_manutencao_inicio from authenticated;

create or replace view controle_manutencao_inicio_atual with (security_invoker = true) as
select distinct on (cliente) cliente, mes, em
from controle_manutencao_inicio
order by cliente, id desc;

grant select on controle_manutencao_inicio_atual to authenticated;

-- Janeiro/2027 para cada cliente que tem controle, uma vez só.
insert into controle_manutencao_inicio (cliente, mes, quem)
select distinct r.cliente, date '2027-01-01', null::uuid
from controle_regioes r
where not exists (select 1 from controle_manutencao_inicio i where i.cliente = r.cliente);

-- ---------------------------------------------------------------------
-- 3. Cada BM no controle: o cliente, a região e o mês
-- ---------------------------------------------------------------------

create or replace view boletins_no_controle with (security_invoker = true) as
with clientes as (
  select distinct on (chave_da_ficha(r.cliente))
         r.cliente, chave_da_ficha(r.cliente) as ficha, i.mes as inicio
  from controle_regioes r
  join controle_manutencao_inicio_atual i on i.cliente = r.cliente
  order by chave_da_ficha(r.cliente), r.cliente
),
cadastro as materialized (
  select x.id, chave_do_nome(x.cliente) as cli, chave_da_base(x.nome) as base,
         nullif(trim(x.regional), '') as regional,
         chave_do_nome(nullif(trim(x.regional), '')) as chave_regional, 0 as pelo_apelido
  from bases x
  union all
  select x.id, chave_do_nome(x.cliente), chave_da_base(a.nome),
         nullif(trim(x.regional), ''), chave_do_nome(nullif(trim(x.regional), '')), 1
  from bases x cross join lateral unnest(x.apelidos) as a(nome)
),
meses as materialized (
  select r.referencia, mes_da_referencia(r.referencia) as mes
  from (select distinct referencia from boletins) r
),
-- As chaves se calculam uma vez por nome, e não uma vez por BM: são poucos
-- clientes e umas centenas de bases, e o contrato lê esta view duas vezes.
nomes as materialized (
  select n.cliente, n.base,
         chave_da_ficha(n.cliente) as ficha,
         chave_do_nome(n.cliente) as cli,
         chave_da_base(n.base) as chave_base
  from (select distinct cliente, coalesce(base, '') as base from boletins) n
),
bm as (
  select b.id, b.numero, b.cliente, b.base, b.referencia,
         n.ficha, n.cli, n.chave_base,
         m.mes,
         s.situacao, s.situacao_em
  from boletins b
  join boletim_situacao s on s.boletim_id = b.id
  join nomes n on n.cliente = b.cliente and n.base = coalesce(b.base, '')
  left join meses m on m.referencia = b.referencia
  where s.situacao in ('fechado', 'enviado', 'faturado')
),
com_regional as (
  -- O nome manda sobre o outro nome, e entre duas, a que tem regional.
  select distinct on (bm.id) bm.*, c.regional,
         -- a chave da base já é chave: sem regional, vale ela
         case when c.regional is not null then c.chave_regional else bm.chave_base end as chave_regiao
  from bm
  left join cadastro c on c.cli = bm.cli and c.base = bm.chave_base
  order by bm.id, c.pelo_apelido, (c.regional is null), c.id
),
regioes as materialized (
  select r.id, r.cliente, chave_do_nome(r.nome) as nome from controle_regioes r
)
select distinct on (b.id)
       b.id as boletim_id, b.numero, b.cliente, b.base, b.referencia, b.mes,
       b.situacao, b.situacao_em, b.regional,
       k.cliente as cliente_controle, k.inicio, g.id as regiao_id
from com_regional b
left join clientes k on k.ficha = b.ficha
left join regioes g on g.cliente = k.cliente
                   and g.nome = b.chave_regiao
order by b.id, g.id;

grant select on boletins_no_controle to authenticated;

-- ---------------------------------------------------------------------
-- 4. A manutenção de cada célula, dos boletins
-- ---------------------------------------------------------------------

create or replace view manutencao_dos_boletins with (security_invoker = true) as
with oms as (
  select b.regiao_id, b.cliente_controle as cliente, b.inicio, b.mes as mes_medido, i.valor,
         coalesce(f.faturada_em,
                  case when b.situacao = 'faturado'
                       then (b.situacao_em at time zone 'America/Sao_Paulo')::date end) as faturada_em
  from boletins_no_controle b
  join boletim_oms i on i.boletim_id = b.boletim_id
  left join om_faturadas f on f.boletim_om_id = i.id
  where b.regiao_id is not null
),
lancamentos as (
  select regiao_id, cliente, mes_medido as mes, valor as medido, 0::numeric as faturado
  from oms
  where mes_medido >= inicio
  union all
  select regiao_id, cliente,
         (date_trunc('month', faturada_em) - interval '1 month')::date, 0, valor
  from oms
  where faturada_em is not null
    and (date_trunc('month', faturada_em) - interval '1 month')::date >= inicio
)
select p.cliente, p.id as periodo_id, p.mes, p.rotulo,
       r.id as regiao_id, r.nome as regiao, r.ordem,
       sum(l.medido)::numeric(14,2)   as medido,
       sum(l.faturado)::numeric(14,2) as faturado
from lancamentos l
join controle_periodos p on p.cliente = l.cliente and p.mes = l.mes
join controle_regioes  r on r.id = l.regiao_id
group by p.cliente, p.id, p.mes, p.rotulo, r.id, r.nome, r.ordem;

grant select on manutencao_dos_boletins to authenticated;

-- ---------------------------------------------------------------------
-- 5. O controle, com a manutenção dos boletins do início em diante
-- ---------------------------------------------------------------------

-- As mesmas colunas da 0005, na mesma ordem: as views de cima (posição, mês,
-- contratos, recebimento) passam a ver a manutenção dos boletins sem mudar.
create or replace view controle_atual with (security_invoker = true) as
select d.cliente, d.periodo_id, d.mes, d.rotulo, d.regiao_id, d.regiao, d.ordem,
       d.categoria, d.medido, d.faturado, d.saldo, d.observacao, d.em, d.quem
from (
  select distinct on (v.periodo_id, v.regiao_id, v.categoria)
         p.cliente, p.id as periodo_id, p.mes, p.rotulo,
         r.id as regiao_id, r.nome as regiao, r.ordem,
         v.categoria, v.medido, v.faturado,
         v.medido - v.faturado as saldo,
         v.observacao, v.em, v.quem
  from controle_valores v
  join controle_periodos p on p.id = v.periodo_id
  join controle_regioes  r on r.id = v.regiao_id
  order by v.periodo_id, v.regiao_id, v.categoria, v.id desc
) d
left join controle_manutencao_inicio_atual i on i.cliente = d.cliente
where not (d.categoria = 'manutencao' and i.mes is not null and d.mes >= i.mes)
union all
select m.cliente, m.periodo_id, m.mes, m.rotulo, m.regiao_id, m.regiao, m.ordem,
       'manutencao'::text, m.medido, m.faturado,
       m.medido - m.faturado,
       'dos boletins'::text, null::timestamptz, null::uuid
from manutencao_dos_boletins m;

grant select on controle_atual to authenticated;

-- ---------------------------------------------------------------------
-- 6. A manutenção do início em diante não se digita
-- ---------------------------------------------------------------------

drop policy if exists manutencao_vem_dos_boletins on controle_valores;
create policy manutencao_vem_dos_boletins on controle_valores as restrictive for insert
  with check (
    categoria <> 'manutencao'
    or not exists (select 1
                     from controle_periodos p
                     join controle_manutencao_inicio_atual i on i.cliente = p.cliente
                    where p.id = controle_valores.periodo_id and p.mes >= i.mes)
  );

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 7. Conferência — toda linha tem de dizer `✓ ok`
-- ---------------------------------------------------------------------

select item, situacao from (
  select 1 as ordem, 'o mes de inicio existe com RLS e sem escrita pela tela' as item,
         case when exists (select 1 from pg_tables where schemaname = 'medicoes'
                            and tablename = 'controle_manutencao_inicio' and rowsecurity)
               and not has_table_privilege('authenticated', 'medicoes.controle_manutencao_inicio', 'insert')
              then '✓ ok' else '!! sem tabela, sem RLS ou com insert' end as situacao
  union all
  select 2, 'todo cliente do controle tem inicio',
         case when not exists (select 1 from controle_regioes r
                                where not exists (select 1 from controle_manutencao_inicio_atual i
                                                   where i.cliente = r.cliente))
              then '✓ ok' else '!! cliente sem inicio' end
  union all
  select 3, 'o mes da referencia se le',
         case when mes_da_referencia('JANEIRO/2027') = date '2027-01-01'
               and mes_da_referencia('Março 2027') = date '2027-03-01'
               and mes_da_referencia('sem mes') is null
              then '✓ ok' else '!! a leitura do mes falhou' end
  union all
  select 4, 'as views novas respondem',
         case when (select count(*) from boletins_no_controle) >= 0
               and (select count(*) from manutencao_dos_boletins) >= 0
               and (select count(*) from controle_posicao) >= 0
              then '✓ ok' else '!! a view nao responde' end
  union all
  select 5, 'a manutencao do inicio em diante nao se digita',
         case when exists (select 1 from pg_policies where schemaname = 'medicoes'
                            and tablename = 'controle_valores'
                            and policyname = 'manutencao_vem_dos_boletins'
                            and permissive = 'RESTRICTIVE')
              then '✓ ok' else '!! a trava nao esta la' end
) r order by ordem;

-- Os BMs de janeiro/2027 em diante que NÃO entraram no controle (base sem
-- regional, regional que não é região do controle, ou cliente sem controle).
-- Vazio é o certo; cada linha é uma base para acertar no cadastro.
select numero, cliente, base, referencia, regional, cliente_controle
from boletins_no_controle
where regiao_id is null and mes >= date '2027-01-01'
order by cliente, base, numero;
