set search_path = medicoes, public;

-- =====================================================================
-- ACERTO das fichas da AEGEA — MUDA O CADASTRO. Rode a prévia antes.
-- =====================================================================
--
-- A AEGEA aparece no Sisloc com cinco nomes de cliente ("AEGEA SANEAMENTO
-- E PARTICIPAÇÕES S.A", "AGUAS DO RIO 1 SPE S.A", "AGUAS DO RIO 4 SPE S.A",
-- "… - COMERCIAL") e a medição de locação é do "ÁGUAS DO RIO / AEGEA". Cada
-- nome tinha as suas fichas de base, e a importação da locação criava mais
-- uma, vazia, no nome da medição. Este acerto:
--
--   1. liga os cinco nomes ao ÁGUAS DO RIO / AEGEA (vínculo, 0012) — a Rio+
--      fica de fora;
--   2. tira município e superintendência que a sugestão pelo nome inventou
--      (município começando por "SETORIZADA") — a ficha fica para o time
--      completar;
--   3. põe a RIO NORTE no BLOCO 4 (é do Águas do Rio 4);
--   4. junta a ficha do ÁGUAS DO RIO / AEGEA que tem dona completa com o
--      mesmo nome — de preferência a do AEGEA SANEAMENTO, que o time
--      preencheu: o nome entra nos outros nomes da dona, o coordenador que
--      faltar nela vem junto, e a duplicada sai. Ficha usada por BM de
--      manutenção não se junta;
--   5. religa cada boletim do Sisloc das medições do grupo à ficha dona do
--      nome dele.
-- =====================================================================
--
-- Rode DEPOIS da 0027 e da prévia (previa-juntar-fichas-da-aegea.sql). O
-- SQL Editor roda o arquivo inteiro de uma vez: se der erro no meio, nada fica. Pode rodar duas vezes: na
-- segunda não acha mais nada para juntar nem religar. A conferência no fim tem
-- de dizer `✓ ok`.

drop table if exists plano_fichas;
drop table if exists plano_religa;

create temp table plano_fichas as
with grupo(k) as (
  values (chave_do_nome('ÁGUAS DO RIO / AEGEA')),
         (chave_do_nome('AEGEA SANEAMENTO E PARTICIPAÇÕES S.A')),
         (chave_do_nome('AGUAS DO RIO 1 SPE S.A')),
         (chave_do_nome('AGUAS DO RIO 4 SPE S.A')),
         (chave_do_nome('AGUAS DO RIO 4 SPE S.A - COMERCIAL'))
),
-- As fichas do grupo, já com os dois acertos de dado:
--   · município começando por SETORIZADA veio da sugestão pelo nome, que
--     errava: município e superintendência saem (ficam para o time);
--   · RIO NORTE é do Águas do Rio 4: BLOCO 4.
fichas as (
  select b.id, b.cliente, b.nome, coalesce(b.apelidos, '{}'::text[]) as apelidos, b.coordenador,
         b.municipio as municipio_antes, b.superintendencia as superintendencia_antes, b.bloco as bloco_antes,
         case when b.municipio ilike 'SETORIZADA%' then null else b.municipio end as municipio,
         case when b.municipio ilike 'SETORIZADA%' then null else b.superintendencia end as superintendencia,
         case when regexp_replace(chave_do_nome(b.nome), '^BASE ', '') = 'GRANDE DIAMETRO RIO NORTE' then 'BLOCO 4'
              else b.bloco end as bloco,
         regexp_replace(chave_do_nome(b.nome), '^BASE ', '') as kn
  from bases b
  where chave_do_nome(b.cliente) in (select k from grupo)
),
nota as (
  select f.*,
         f.municipio is not null and f.superintendencia is not null and f.bloco is not null as completa,
         chave_do_nome(f.cliente) like 'AEGEA SANEAMENTO%' as do_sisloc_aegea
  from fichas f
),
-- Cada nome (e outro nome) das fichas, sem o BASE da frente.
nomes as (
  select f.id, regexp_replace(chave_do_nome(n), '^BASE ', '') as kn
  from fichas f cross join lateral unnest(array[f.nome] || f.apelidos) as n
),
-- O dono de cada nome: a ficha completa; entre completas, a do AEGEA
-- SANEAMENTO (a que o time preencheu), a com coordenador, a mais antiga.
dono as (
  select distinct on (n.kn) n.kn, t.id as dono_id
  from nomes n join nota t on t.id = n.id
  order by n.kn, t.completa desc, t.do_sisloc_aegea desc, (t.coordenador is not null) desc, t.id
),
-- A ficha do ÁGUAS DO RIO / AEGEA que a importação da locação criou e que
-- tem dona completa com o mesmo nome se junta a ela — a não ser que algum BM
-- de manutenção use essa ficha pelo nome e pelo cliente dela.
plano as (
  select t.*, d.dono_id,
         t.id <> d.dono_id
         and chave_do_nome(t.cliente) = chave_do_nome('ÁGUAS DO RIO / AEGEA')
         and (select x.completa from nota x where x.id = d.dono_id)
         and not exists (select 1 from boletins bm
                          where chave_do_nome(bm.cliente) = chave_do_nome(t.cliente)
                            and regexp_replace(chave_do_nome(bm.base), '^BASE ', '') in (select kn from nomes where nomes.id = t.id))
         as junta
  from nota t join dono d on d.kn = t.kn
),
-- Para onde vai cada boletim do Sisloc das medições do grupo: a dona do nome
-- dele — quando não tem ficha, quando a dele se junta, ou quando a dona está
-- completa e a dele não (ou é de outro nome: a RIO NORTE ligada à VILA KOSMOS).
religa as (
  select lb.id, lb.medicao_id, lb.base_nome, lb.base_id as de_id, d.dono_id as para_id
  from locacao_boletins lb
  join locacao_medicoes m on m.id = lb.medicao_id and chave_do_nome(m.cliente) in (select k from grupo)
  join dono d on d.kn = regexp_replace(chave_do_nome(lb.base_nome), '^BASE ', '')
  join plano p on p.id = d.dono_id
  left join plano a on a.id = lb.base_id
  where lb.base_id is distinct from d.dono_id
    and (lb.base_id is null
         or a.id is null
         or a.junta
         or (p.completa and not a.completa)
         or (p.completa and not exists (select 1 from nomes n where n.id = lb.base_id
                                          and n.kn = regexp_replace(chave_do_nome(lb.base_nome), '^BASE ', ''))))
)
select id, dono_id, junta, municipio, superintendencia, bloco, municipio_antes, bloco_antes from plano;

create temp table plano_religa as
with grupo(k) as (
  values (chave_do_nome('ÁGUAS DO RIO / AEGEA')),
         (chave_do_nome('AEGEA SANEAMENTO E PARTICIPAÇÕES S.A')),
         (chave_do_nome('AGUAS DO RIO 1 SPE S.A')),
         (chave_do_nome('AGUAS DO RIO 4 SPE S.A')),
         (chave_do_nome('AGUAS DO RIO 4 SPE S.A - COMERCIAL'))
),
-- As fichas do grupo, já com os dois acertos de dado:
--   · município começando por SETORIZADA veio da sugestão pelo nome, que
--     errava: município e superintendência saem (ficam para o time);
--   · RIO NORTE é do Águas do Rio 4: BLOCO 4.
fichas as (
  select b.id, b.cliente, b.nome, coalesce(b.apelidos, '{}'::text[]) as apelidos, b.coordenador,
         b.municipio as municipio_antes, b.superintendencia as superintendencia_antes, b.bloco as bloco_antes,
         case when b.municipio ilike 'SETORIZADA%' then null else b.municipio end as municipio,
         case when b.municipio ilike 'SETORIZADA%' then null else b.superintendencia end as superintendencia,
         case when regexp_replace(chave_do_nome(b.nome), '^BASE ', '') = 'GRANDE DIAMETRO RIO NORTE' then 'BLOCO 4'
              else b.bloco end as bloco,
         regexp_replace(chave_do_nome(b.nome), '^BASE ', '') as kn
  from bases b
  where chave_do_nome(b.cliente) in (select k from grupo)
),
nota as (
  select f.*,
         f.municipio is not null and f.superintendencia is not null and f.bloco is not null as completa,
         chave_do_nome(f.cliente) like 'AEGEA SANEAMENTO%' as do_sisloc_aegea
  from fichas f
),
-- Cada nome (e outro nome) das fichas, sem o BASE da frente.
nomes as (
  select f.id, regexp_replace(chave_do_nome(n), '^BASE ', '') as kn
  from fichas f cross join lateral unnest(array[f.nome] || f.apelidos) as n
),
-- O dono de cada nome: a ficha completa; entre completas, a do AEGEA
-- SANEAMENTO (a que o time preencheu), a com coordenador, a mais antiga.
dono as (
  select distinct on (n.kn) n.kn, t.id as dono_id
  from nomes n join nota t on t.id = n.id
  order by n.kn, t.completa desc, t.do_sisloc_aegea desc, (t.coordenador is not null) desc, t.id
),
-- A ficha do ÁGUAS DO RIO / AEGEA que a importação da locação criou e que
-- tem dona completa com o mesmo nome se junta a ela — a não ser que algum BM
-- de manutenção use essa ficha pelo nome e pelo cliente dela.
plano as (
  select t.*, d.dono_id,
         t.id <> d.dono_id
         and chave_do_nome(t.cliente) = chave_do_nome('ÁGUAS DO RIO / AEGEA')
         and (select x.completa from nota x where x.id = d.dono_id)
         and not exists (select 1 from boletins bm
                          where chave_do_nome(bm.cliente) = chave_do_nome(t.cliente)
                            and regexp_replace(chave_do_nome(bm.base), '^BASE ', '') in (select kn from nomes where nomes.id = t.id))
         as junta
  from nota t join dono d on d.kn = t.kn
),
-- Para onde vai cada boletim do Sisloc das medições do grupo: a dona do nome
-- dele — quando não tem ficha, quando a dele se junta, ou quando a dona está
-- completa e a dele não (ou é de outro nome: a RIO NORTE ligada à VILA KOSMOS).
religa as (
  select lb.id, lb.medicao_id, lb.base_nome, lb.base_id as de_id, d.dono_id as para_id
  from locacao_boletins lb
  join locacao_medicoes m on m.id = lb.medicao_id and chave_do_nome(m.cliente) in (select k from grupo)
  join dono d on d.kn = regexp_replace(chave_do_nome(lb.base_nome), '^BASE ', '')
  join plano p on p.id = d.dono_id
  left join plano a on a.id = lb.base_id
  where lb.base_id is distinct from d.dono_id
    and (lb.base_id is null
         or a.id is null
         or a.junta
         or (p.completa and not a.completa)
         or (p.completa and not exists (select 1 from nomes n where n.id = lb.base_id
                                          and n.kn = regexp_replace(chave_do_nome(lb.base_nome), '^BASE ', ''))))
)
select id, para_id from religa;

-- 1. Os vínculos, em nome da primeira pessoa da diretoria.
insert into vinculos_de_cliente (nome, cliente, quem)
select distinct on (chave_do_nome(b.cliente)) b.cliente, 'ÁGUAS DO RIO / AEGEA',
       (select p.id from perfis p where p.ativo and p.papel = 'diretoria' order by p.id limit 1)
from bases b
where chave_do_nome(b.cliente) in (chave_do_nome('AEGEA SANEAMENTO E PARTICIPAÇÕES S.A'),
                                   chave_do_nome('AGUAS DO RIO 1 SPE S.A'),
                                   chave_do_nome('AGUAS DO RIO 4 SPE S.A'),
                                   chave_do_nome('AGUAS DO RIO 4 SPE S.A - COMERCIAL'))
  and not exists (select 1 from vinculos_de_cliente v where chave_do_nome(v.nome) = chave_do_nome(b.cliente));

-- 2 e 3. Os dados inventados saem; a RIO NORTE vai para o BLOCO 4.
update bases b
set municipio = p.municipio, superintendencia = p.superintendencia, bloco = p.bloco, atualizado_em = now()
from plano_fichas p
where p.id = b.id and (p.municipio is distinct from p.municipio_antes or p.bloco is distinct from p.bloco_antes);

-- 4a. A dona ganha os nomes da que se junta, e o coordenador que lhe faltar.
update bases d
set apelidos = coalesce((select array_agg(distinct n) from (
                  select unnest(coalesce(d.apelidos, '{}'::text[])) as n
                  union
                  select x.nome from bases x join plano_fichas p on p.id = x.id where p.junta and p.dono_id = d.id
                  union
                  select unnest(coalesce(x.apelidos, '{}'::text[])) from bases x join plano_fichas p on p.id = x.id
                   where p.junta and p.dono_id = d.id
                ) t where regexp_replace(chave_do_nome(n), '^BASE ', '') <> regexp_replace(chave_do_nome(d.nome), '^BASE ', '')), '{}'::text[]),
    coordenador = coalesce(d.coordenador, (select x.coordenador from bases x join plano_fichas p on p.id = x.id
                                            where p.junta and p.dono_id = d.id and x.coordenador is not null limit 1)),
    coordenador_contato = coalesce(d.coordenador_contato, (select x.coordenador_contato from bases x join plano_fichas p on p.id = x.id
                                            where p.junta and p.dono_id = d.id and x.coordenador_contato is not null limit 1)),
    atualizado_em = now()
where exists (select 1 from plano_fichas p where p.junta and p.dono_id = d.id);

-- 5. Os boletins do Sisloc vão para a dona do nome.
update locacao_boletins lb set base_id = r.para_id from plano_religa r where r.id = lb.id;

-- 4b. O BM que tinha a ficha que se junta escolhida passa para a dona.
update locacao_manutencoes lm set base_id = p.dono_id
from plano_fichas p where p.junta and lm.base_id = p.id;

-- 4c. A duplicada sai.
delete from bases b using plano_fichas p where p.junta and p.id = b.id;

-- Conferência — toda linha tem de dizer `✓ ok`
select ordem, o_que, situacao from (
  select 1 as ordem, 'os nomes da AEGEA ligados ao ÁGUAS DO RIO / AEGEA' as o_que,
         case when not exists (select 1 from bases b
                                where chave_do_nome(b.cliente) in (chave_do_nome('AEGEA SANEAMENTO E PARTICIPAÇÕES S.A'),
                                                                   chave_do_nome('AGUAS DO RIO 1 SPE S.A'),
                                                                   chave_do_nome('AGUAS DO RIO 4 SPE S.A'),
                                                                   chave_do_nome('AGUAS DO RIO 4 SPE S.A - COMERCIAL'))
                                  and not exists (select 1 from vinculos_de_cliente v
                                                   where chave_do_nome(v.nome) = chave_do_nome(b.cliente)))
              then '✓ ok' else '!! faltou vínculo' end as situacao
  union all
  select 2, 'nenhuma ficha com município inventado (SETORIZADA…)',
         case when not exists (select 1 from bases where municipio ilike 'SETORIZADA%') then '✓ ok' else '!! sobrou' end
  union all
  select 3, 'a RIO NORTE no BLOCO 4',
         case when not exists (select 1 from bases where regexp_replace(chave_do_nome(nome), '^BASE ', '') = 'GRANDE DIAMETRO RIO NORTE'
                                and bloco is distinct from 'BLOCO 4')
              then '✓ ok' else '!! confira a RIO NORTE' end
  union all
  select 4, 'nenhum boletim de locação ligado a ficha que saiu',
         case when not exists (select 1 from locacao_boletins lb where lb.base_id is not null
                                and not exists (select 1 from bases b where b.id = lb.base_id))
              then '✓ ok' else '!! boletim sem ficha' end
  union all
  select 5, 'fichas juntadas / boletins religados',
         (select count(*) from plano_fichas where junta) || ' / ' || (select count(*) from plano_religa)
) c
order by ordem;
