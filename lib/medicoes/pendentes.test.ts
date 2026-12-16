// Prova da conta dos pendentes de faturamento.

import { deepStrictEqual as d, strictEqual as e } from "node:assert/strict";
import { test } from "node:test";
import type { BoletimAtual } from "./medicoes.ts";
import {
  atrasadoParaEnviar,
  boletinsDosPendentes,
  clientesDosPendentes,
  enderecoDoRecorte,
  mesDoEndereco,
  noRecorte,
  pendentesDosBoletins,
  periodoDoRecorte,
  recorteDoEndereco,
  resumoDosPendentes,
  tipoDoEquipamento,
} from "./pendentes.ts";

const AEGEA = "AGUAS DO RIO 4 SPE S.A";
const vinculos = [
  { nome: AEGEA, cliente: "ÁGUAS DO RIO / AEGEA" },
  { nome: "AEGEA SANEAMENTO E PARTICIPACOES S.A", cliente: "ÁGUAS DO RIO / AEGEA" },
];

const bm = (o: Partial<BoletimAtual> & { id: number }): BoletimAtual => ({
  numero: `BM-${String(o.id).padStart(4, "0")}`,
  cliente: AEGEA,
  referencia: "OUTUBRO/2026",
  observacao: null,
  criado_em: "2026-10-01T10:00:00-03:00",
  criado_por_nome: null,
  situacao: "fechado",
  situacao_em: "2026-11-03T10:00:00-03:00",
  situacao_por_nome: null,
  oms: 0,
  valor: 0,
  custo: null,
  primeira_om: null,
  ultima_om: null,
  base: "SÃO JOÃO DE MERITI - BAIXADA 1 - SERVIÇO",
  contato: null,
  email: null,
  telefone: null,
  local_obra: null,
  fechado_em: null,
  modelo: "aguas",
  documento: null,
  faturado: 0,
  oms_faturadas: 0,
  ...o,
});

const om = (boletim_id: number, n: string, valor: number, faturada = false, equipamento = "BOMBA SUBMERSIVEL 2\"") => ({
  boletim_id,
  om: n,
  om_retirada: null,
  recibo_entrega: null,
  patrimonio: null,
  equipamento,
  chegada_em: null,
  aberta_em: "2026-10-06",
  valor,
  faturada,
});

const bases = [
  { cliente: AEGEA, nome: "SÃO JOÃO DE MERITI - BAIXADA 1 - SERVIÇO", regional: "Baixada I", apelidos: null },
  { cliente: AEGEA, nome: "PENHA - CAV NORTE", regional: "VCG", apelidos: null },
];

const boletins = [
  bm({ id: 1 }),
  bm({ id: 2, situacao: "enviado", referencia: "SETEMBRO/2026", base: "PENHA - CAV NORTE" }),
  bm({ id: 3, situacao: "aberto" }),
  bm({ id: 4, situacao: "faturado" }),
  bm({ id: 5, situacao: "enviado", cliente: "RIO+ SANEAMENTO", base: "BASE X" }),
];
const oms = [
  om(1, "100", 500),
  om(1, "101", 300, true),
  om(1, "102", 0),
  om(2, "200", 1200, false, "MARTELO ROMPEDOR 30KG"),
  om(3, "300", 999),
  om(4, "400", 999),
  om(5, "500", 50, false, "GERADOR 3,5 KVA"),
];

test("pendente é a OM de BM fechado ou enviado, não faturada e com valor", () => {
  const p = pendentesDosBoletins(boletins, oms, bases);
  d(
    p.map((l) => l.om),
    ["200", "100", "500"],
  );
  e(p[0].regional, "VCG");
  e(p[1].regional, "BAIXADA I");
  e(p[2].regional, "");
  e(p[0].mes, 202609);
  e(p[0].tipo, "Martelo rompedor");
});

test("o recorte por cliente junta os nomes do vínculo, e por regional e mês", () => {
  const p = pendentesDosBoletins(boletins, oms, bases);
  const aegea = "AGUAS DO RIO AEGEA";
  d(
    p.filter((l) => noRecorte(l, { cliente: aegea, regional: null, de: 0, ate: 0 }, vinculos)).map((l) => l.om),
    ["200", "100"],
  );
  d(
    p.filter((l) => noRecorte(l, { cliente: "", regional: "VCG", de: 0, ate: 0 }, vinculos)).map((l) => l.om),
    ["200"],
  );
  d(
    p.filter((l) => noRecorte(l, { cliente: "", regional: "", de: 0, ate: 0 }, vinculos)).map((l) => l.om),
    ["500"],
  );
  d(
    p.filter((l) => noRecorte(l, { cliente: "", regional: null, de: 202610, ate: 202612 }, vinculos)).map((l) => l.om),
    ["100", "500"],
  );
});

test("clientes com pendente, um por ficha, do maior valor ao menor", () => {
  const p = pendentesDosBoletins(boletins, oms, bases);
  d(clientesDosPendentes(p, vinculos), [
    { chave: "AGUAS DO RIO AEGEA", nome: "ÁGUAS DO RIO / AEGEA", valor: 1700 },
    { chave: "RIO SANEAMENTO", nome: "RIO+ SANEAMENTO", valor: 50 },
  ]);
});

test("o resumo soma por mês, regional, situação e tipo", () => {
  const p = pendentesDosBoletins(boletins, oms, bases);
  const r = resumoDosPendentes(p, ["VCG", "BAIXADA I"]);
  e(r.valor, 1750);
  e(r.oms, 3);
  e(r.bms, 3);
  e(r.maisAntigo, 202609);
  d(
    r.porMes.map((m) => [m.rotulo, m.valor, m.bms]),
    [
      ["Setembro/2026", 1200, 1],
      ["Outubro/2026", 550, 2],
    ],
  );
  d(
    r.porRegional.map((x) => [x.regional, x.valor, x.bases.map((b) => b.base)]),
    [
      ["VCG", 1200, ["PENHA - CAV NORTE"]],
      ["BAIXADA I", 500, ["SÃO JOÃO DE MERITI - BAIXADA 1 - SERVIÇO"]],
      ["", 50, ["BASE X"]],
    ],
  );
  d(
    r.porSituacao.map((x) => [x.situacao, x.valor, x.bms]),
    [
      ["fechado", 500, 1],
      ["enviado", 1250, 2],
    ],
  );
  d(
    r.porTipo.map((x) => x.tipo),
    ["Martelo rompedor", "Bomba submersível", "Gerador"],
  );
});

test("sem pendente, o resumo é zero e as listas vazias", () => {
  const r = resumoDosPendentes([]);
  d([r.valor, r.oms, r.bms, r.maisAntigo, r.porMes.length], [0, 0, 0, 0, 0]);
});

test("os boletins saem mês a mês com as suas OMs", () => {
  const p = pendentesDosBoletins(boletins, oms, bases);
  const g = boletinsDosPendentes(p);
  d(
    g.map((m) => [m.rotulo, m.valor, m.boletins.map((b) => [b.numero, b.valor, b.oms.length])]),
    [
      ["Setembro/2026", 1200, [["BM-0002", 1200, 1]]],
      [
        "Outubro/2026",
        550,
        [
          ["BM-0001", 500, 1],
          ["BM-0005", 50, 1],
        ],
      ],
    ],
  );
});

test("o tipo sai do nome do equipamento", () => {
  e(tipoDoEquipamento("BOMBA DE MANGOTE 3\" HONDA"), "Bomba de mangote");
  e(tipoDoEquipamento("Cortadora de piso Husqvarna"), "Cortadora de piso");
  e(tipoDoEquipamento("CORTADORA MANUAL STIHL TS420"), "Cortadora manual");
  e(tipoDoEquipamento("COMPACTADOR DE SOLO (SAPO)"), "Compactador de solo");
  e(tipoDoEquipamento("ROÇADEIRA STIHL"), "Roçadeira");
  e(tipoDoEquipamento("ANDAIME TUBULAR"), "Andaime");
  e(tipoDoEquipamento(null), "Sem equipamento");
});

test("fechado há mais de 10 dias está atrasado para enviar", () => {
  const hoje = new Date("2026-11-20T12:00:00-03:00");
  e(atrasadoParaEnviar({ situacao: "fechado", desde: "2026-11-03T10:00:00-03:00" }, hoje), true);
  e(atrasadoParaEnviar({ situacao: "fechado", desde: "2026-11-15T10:00:00-03:00" }, hoje), false);
  e(atrasadoParaEnviar({ situacao: "enviado", desde: "2026-10-01T10:00:00-03:00" }, hoje), false);
});

test("o recorte vai e volta pelo endereço", () => {
  e(mesDoEndereco("202613"), 0);
  e(mesDoEndereco("abc"), 0);
  e(mesDoEndereco("202603"), 202603);
  const f = recorteDoEndereco({ cliente: "AGUAS DO RIO AEGEA", regional: "baixada i", de: "202603", ate: "" });
  d(f, { cliente: "AGUAS DO RIO AEGEA", regional: "BAIXADA I", de: 202603, ate: 0 });
  e(enderecoDoRecorte(f), "?cliente=AGUAS+DO+RIO+AEGEA&regional=BAIXADA+I&de=202603");
  e(enderecoDoRecorte(recorteDoEndereco({})), "");
  e(recorteDoEndereco({ regional: "" }).regional, "");
});

test("o período sai do recorte, ou dos meses com pendente", () => {
  e(periodoDoRecorte({ de: 0, ate: 0 }, [202603, 202611, 0]), "Março/2026 a Novembro/2026");
  e(periodoDoRecorte({ de: 202610, ate: 0 }, [202603, 202611]), "Outubro/2026 a Novembro/2026");
  e(periodoDoRecorte({ de: 0, ate: 0 }, [202609]), "Setembro/2026");
  e(periodoDoRecorte({ de: 0, ate: 0 }, []), "Todos os meses");
});
