set search_path = medicoes, public;

-- =====================================================================
-- PRÉVIA do acerto das fichas da AEGEA — SÓ LÊ. Não muda nada.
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
-- Rode, confira e mande o resultado. Só depois rode juntar-fichas-da-aegea.sql.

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
select o_que, de, para, detalhe from (
  select 1 as o, '1 VÍNCULO' as o_que, c.cliente as de, 'ÁGUAS DO RIO / AEGEA' as para,
         'passa a ser o mesmo cliente' as detalhe
  from (select distinct on (chave_do_nome(b.cliente)) b.cliente from bases b
         where chave_do_nome(b.cliente) in (select k from grupo)
           and chave_do_nome(b.cliente) <> chave_do_nome('ÁGUAS DO RIO / AEGEA')) c
  where not exists (select 1 from vinculos_de_cliente v where chave_do_nome(v.nome) = chave_do_nome(c.cliente))
  union all
  select 2, '2 CORRIGE', nome || ' [' || cliente || ']',
         concat_ws(' · ', coalesce(municipio, '(sem município)'), coalesce(superintendencia, '(sem superint.)'), bloco),
         'era ' || concat_ws(' · ', municipio_antes, superintendencia_antes, bloco_antes)
  from plano
  where municipio is distinct from municipio_antes or bloco is distinct from bloco_antes
  union all
  select 3, '3 JUNTA', p.nome || ' [' || p.cliente || ']',
         d.nome || ' [' || d.cliente || ']',
         'dona: ' || concat_ws(' · ', d.municipio, d.superintendencia, d.bloco)
         || ' · boletins religados: ' || (select count(*) from religa r where r.de_id = p.id)
  from plano p join plano d on d.id = p.dono_id
  where p.junta
  union all
  select 4, '4 RELIGA', r.base_nome || ' (medição #' || r.medicao_id || ')',
         coalesce(pa.nome || ' [' || pa.cliente || ']', '—'),
         'estava em: ' || coalesce(de.nome || ' [' || de.cliente || ']', 'nenhuma ficha')
  from religa r left join plano pa on pa.id = r.para_id left join bases de on de.id = r.de_id
  union all
  select 5, '5 FICA PARA O TIME', p.nome || ' [' || p.cliente || ']',
         concat_ws(' · ', coalesce(p.municipio, '(sem município)'), coalesce(p.superintendencia, '(sem superint.)'),
                   coalesce(p.bloco, '(sem bloco)')),
         'incompleta, sem ficha completa de mesmo nome: completar em Bases ou trocar a ficha na medição'
  from plano p
  where not p.completa and not p.junta
    and (exists (select 1 from locacao_boletins lb where lb.base_id = p.id
                  and not exists (select 1 from religa r where r.id = lb.id))
         or exists (select 1 from religa r where r.para_id = p.id))
) r
order by o, de;
