// O papel unificado: os três boletins da GSO - Campo Grande que ficaram sem
// enviar (outubro, novembro e dezembro/2026) num papel só.

import { strictEqual as e } from "node:assert/strict";
import { test } from "node:test";
import {
  arquivoUnificado,
  baseCombina,
  cabecalhoUnificado,
  emOrdem,
  mesesJuntos,
  oQueMaisSeRepete,
  porQueNaoUnifica,
} from "./unificado.ts";

const RIO = "RIO + SANEAMENTO BL3 S.A";
const bm = (id: number, documento: string, referencia: string, base: string, local: string, situacao = "fechado") => ({
  id,
  numero: `BM-0${id}`,
  cliente: RIO,
  base,
  referencia,
  documento,
  situacao: situacao as "fechado",
  contato: "Sra. Natalia",
  email: "natalia@cliente.exemplo",
  telefone: "21 97102-8166",
  local_obra: local,
  modelo: "rio_mais" as const,
});
const DEZ = bm(190, "15", "DEZEMBRO/2026", "CAMPO GRANDE GSO", "RUA DOS LOMOEIROS, 118 - CAMPO GRANDE");
const OUT = bm(168, "13", "OUTUBRO/2026", "GSO - CAMPO GRANDE", "RUA DOS LIMOEIROS, 118 - CAMPO GRANDE");
const NOV = bm(179, "14", "NOVEMBRO/2026", "GSO - CAMPO GRANDE", "RUA DOS LIMOEIROS, 118 - CAMPO GRANDE");

test("os boletins vão do mês mais antigo ao mais novo, e o cabeçalho diz que são três", () => {
  e(emOrdem([DEZ, OUT, NOV]).map((b) => b.documento).join(","), "13,14,15");
  const c = cabecalhoUnificado([DEZ, OUT, NOV]);
  e(c.documentos, "13 · 14 · 15");
  e(c.meses, "OUTUBRO A DEZEMBRO / 2026");
  // a grafia que mais se repete ganha a do de dezembro
  e(c.base, "GSO - CAMPO GRANDE");
  e(c.local_obra, "RUA DOS LIMOEIROS, 118 - CAMPO GRANDE");
  e(c.modelo, "rio_mais");
});

test("meses que não são seguidos, ou de anos diferentes, saem um por um", () => {
  e(mesesJuntos([OUT, DEZ]), "OUTUBRO / 2026 · DEZEMBRO / 2026");
  e(mesesJuntos([DEZ, { ...NOV, referencia: "JANEIRO/2027" }]), "DEZEMBRO / 2026 · JANEIRO / 2027");
  e(mesesJuntos([OUT, { ...NOV, referencia: "OUTUBRO / 2026" }]), "OUTUBRO / 2026");
});

test("no empate, vale o do boletim mais novo", () => {
  e(oQueMaisSeRepete(["A", "B"]), "B");
  e(oQueMaisSeRepete(["A", null, "a", "B"]), "a");
  e(oQueMaisSeRepete([null, " "]), "");
});

test("só junta dois ou mais, do mesmo cliente, sem nenhum aberto", () => {
  e(porQueNaoUnifica([OUT, NOV, DEZ]), null);
  e(porQueNaoUnifica([OUT, { ...NOV, cliente: "RIO+ SANEAMENTO BL3 S.A." }]), null);
  e(porQueNaoUnifica([OUT])?.startsWith("Escolha"), true);
  e(porQueNaoUnifica([OUT, { ...NOV, cliente: "AEGEA SANEAMENTO" }])?.includes("clientes diferentes"), true);
  e(porQueNaoUnifica([OUT, { ...NOV, situacao: "aberto" as "fechado" }])?.includes("BM-0179"), true);
});

test("o nome do PDF diz que é unificado e quais são", () => {
  e(arquivoUnificado([DEZ, OUT, NOV]), "BM MANUTENÇÃO UNIFICADO - GSO - CAMPO GRANDE - Nº 13, 14, 15 - OUTUBRO A DEZEMBRO-2026");
});

test("a busca acha a base com as palavras em outra ordem", () => {
  e(baseCombina("CAMPO GRANDE GSO", "GSO - CAMPO GRANDE"), true);
  e(baseCombina("BASE GSO - CAMPO GRANDE", "campo grande"), true);
  e(baseCombina("GSO - SANTA CRUZ", "GSO - CAMPO GRANDE"), false);
  e(baseCombina("QUALQUER", ""), true);
});
