set search_path = medicoes, public;

-- =====================================================================
-- Diagnóstico: a locação e a manutenção acham a mesma base?
-- SÓ LÊ. Não muda nada no banco. Cole inteiro e rode; sai uma tabela só.
-- =====================================================================
--
-- Olha as medições de locação dos últimos 3 meses e diz, para cada uma:
--
--   1 LOCAÇÃO     cada boletim do Sisloc: a ficha do cadastro ligada a ele,
--                 se tem município/superintendência/bloco/coordenador, e se
--                 existe OUTRA ficha com o mesmo nome (de outro cliente) —
--                 que é o sinal de que a importação criou uma ficha nova em
--                 vez de achar a que o time já tinha preenchido.
--   2 MANUTENÇÃO  cada BM incluído: a ficha que o nome e o cliente do BM
--                 acham, e as fichas de mesmo nome em outros clientes.
--   3 CASAMENTO   a soma por município · superintendência · bloco: o que
--                 só aparece na locação, o que só aparece na manutenção, e
--                 o que casou.
--   4 CLIENTES    os nomes de cliente que as fichas usam, quantas fichas
--                 cada um tem e se estão ligados ao cliente da medição.
--
-- Mande o resultado (print ou "Copy as CSV") de volta.
-- =====================================================================

with
-- Cada ficha por cada nome dela (o nome e os outros nomes), sem o "BASE" da frente.
nomes as (
  select b.id, b.cliente, b.nome, b.projeto, b.municipio, b.superintendencia, b.bloco, b.coordenador,
         chave_do_nome(b.cliente) as kc,
         regexp_replace(chave_do_nome(n), '^BASE ', '') as kn
  from bases b
  cross join lateral unnest(array[b.nome] || coalesce(b.apelidos, '{}'::text[])) as n
),
dados as (
  select id,
         case when municipio is null or superintendencia is null or bloco is null
              then 'SEM ' || concat_ws('/', case when municipio is null then 'município' end,
                                             case when superintendencia is null then 'superintendência' end,
                                             case when bloco is null then 'bloco' end)
              else concat_ws(' · ', municipio, superintendencia, bloco) end as aegea,
         municipio is not null and superintendencia is not null and bloco is not null as completa,
         coordenador
  from bases
),
med as (
  select m.id, m.cliente, m.mes, m.superintendencia,
         to_char(m.mes, 'MM/YYYY') || ' · ' || coalesce(m.superintendencia, 'sem superintendência') || ' · #' || m.id as rotulo
  from locacao_medicoes m
  where m.mes >= (date_trunc('month', now()) - interval '3 months')::date
),
loc as (
  select md.id as mid, md.rotulo, md.cliente as mcli, lb.id, lb.base_id, lb.base_nome,
         regexp_replace(chave_do_nome(lb.base_nome), '^BASE ', '') as kn,
         coalesce((select sum(i.valor_total) from locacao_itens i where i.boletim_id = lb.id), 0) as valor
  from med md join locacao_boletins lb on lb.medicao_id = md.id
),
bm as (
  select md.id as mid, md.rotulo, b.id, b.cliente, b.base, coalesce(b.documento, b.numero) as documento,
         chave_do_nome(b.cliente) as kc,
         regexp_replace(chave_do_nome(b.base), '^BASE ', '') as kn,
         coalesce((select sum(o.valor) from boletim_oms o where o.boletim_id = b.id), 0) as valor
  from med md
  join locacao_manutencoes lm on lm.medicao_id = md.id
  join boletins b on b.id = lm.boletim_id
),
-- A ficha que cada BM acha: mesmo cliente e mesmo nome (ou outro nome).
bm_ficha as (
  select distinct on (bm.id, bm.mid) bm.*, n.id as ficha_id
  from bm left join nomes n on n.kc = bm.kc and n.kn = bm.kn
  order by bm.id, bm.mid, n.id
),
-- Os três lados do casamento, pela ficha de cada um.
lado as (
  select l.mid, l.rotulo, 'locação' as tipo, l.valor, b.municipio, b.superintendencia, b.bloco
  from loc l left join bases b on b.id = l.base_id
  union all
  select f.mid, f.rotulo, 'manutenção', f.valor, b.municipio, b.superintendencia, b.bloco
  from bm_ficha f left join bases b on b.id = f.ficha_id
)
select secao, medicao, item, ficha, situacao from (

  -- 1. LOCAÇÃO
  select 1 as o, '1 LOCAÇÃO' as secao, l.rotulo as medicao,
         l.base_nome || ' · ' || translate(to_char(l.valor, 'FM999,999,990.00'), ',.', '.,') as item,
         coalesce(b.nome || ' [' || b.cliente || ']', '—') as ficha,
         case
           when l.base_id is null then '!! sem ficha ligada'
           when not d.completa then '!! ficha ' || d.aegea || coalesce(' — há ficha COMPLETA de mesmo nome: ' ||
                (select string_agg(distinct n.nome || ' [' || n.cliente || ']', '; ')
                   from nomes n join dados d2 on d2.id = n.id
                  where n.kn = l.kn and n.id <> l.base_id and d2.completa), '')
           when d.coordenador is null then 'ok, sem coordenador · ' || d.aegea
           else '✓ ' || d.aegea
         end ||
         coalesce(' · outras fichas com este nome: ' ||
                (select string_agg(distinct n.nome || ' [' || n.cliente || ']', '; ')
                   from nomes n where n.kn = l.kn and n.id is distinct from l.base_id), '') as situacao
  from loc l left join bases b on b.id = l.base_id left join dados d on d.id = l.base_id

  union all

  -- 2. MANUTENÇÃO
  select 2, '2 MANUTENÇÃO', f.rotulo,
         f.documento || ' · ' || coalesce(f.base, 'sem base') || ' · ' || translate(to_char(f.valor, 'FM999,999,990.00'), ',.', '.,'),
         coalesce(b.nome || ' [' || b.cliente || ']', '— (cliente do BM: ' || f.cliente || ')'),
         case
           when f.ficha_id is null then '!! fora do cadastro com o cliente do BM'
           when not d.completa then '!! ficha ' || d.aegea
           else '✓ ' || d.aegea
         end ||
         coalesce(' · fichas de mesmo nome em outro cliente: ' ||
                (select string_agg(distinct n.nome || ' [' || n.cliente || ']' ||
                                   case when d2.completa then ' (completa)' else '' end, '; ')
                   from nomes n join dados d2 on d2.id = n.id
                  where n.kn = f.kn and n.kc <> f.kc), '')
  from bm_ficha f left join bases b on b.id = f.ficha_id left join dados d on d.id = f.ficha_id

  union all

  -- 3. CASAMENTO
  select 3, '3 CASAMENTO', rotulo, grupo,
         'locação ' || translate(to_char(coalesce(vl, 0), 'FM999,999,990.00'), ',.', '.,') ||
         ' | manutenção ' || translate(to_char(coalesce(vm, 0), 'FM999,999,990.00'), ',.', '.,'),
         case
           when vazio then '!! sem os dados da AEGEA: cai no "—" do resumo'
           when parecidas > 1 then '!! grafia diferente de outra linha (espaço, acento ou maiúscula): não casa'
           when nl = 0 then '!! só manutenção: não casou com nenhuma base de locação'
           when nm = 0 then 'só locação'
           else '✓ casou'
         end
  from (
    select rotulo,
           coalesce(municipio, '—') || ' · ' || coalesce(superintendencia, '—') || ' · ' || coalesce(bloco, '—') as grupo,
           sum(valor) filter (where tipo = 'locação') as vl,
           sum(valor) filter (where tipo = 'manutenção') as vm,
           count(*) filter (where tipo = 'locação') as nl,
           count(*) filter (where tipo = 'manutenção') as nm,
           municipio is null and superintendencia is null and bloco is null as vazio,
           count(*) over (partition by rotulo, chave_do_nome(municipio), chave_do_nome(superintendencia), chave_do_nome(bloco)) as parecidas
    from lado
    group by rotulo, municipio, superintendencia, bloco
  ) g

  union all

  -- 4. CLIENTES
  select 4, '4 CLIENTES', '',
         b.cliente,
         count(*) || ' ficha(s), ' || count(*) filter (where d.completa) || ' completa(s)',
         case
           when exists (select 1 from med where chave_do_nome(med.cliente) = chave_do_nome(b.cliente))
             then 'é o cliente da medição'
           when exists (select 1 from vinculos_de_cliente v join med on true
                         where chave_do_nome(v.nome) = chave_do_nome(b.cliente)
                           and chave_do_nome(v.cliente) = chave_do_nome(med.cliente))
             then 'ligado ao cliente da medição (vínculo)'
           else 'NÃO ligado ao cliente da medição'
         end
  from bases b join dados d on d.id = b.id
  group by b.cliente

) r
order by o, medicao, situacao desc, item;
