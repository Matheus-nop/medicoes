// O papel unificado: vários boletins da mesma base (ou do mesmo cliente) num
// papel só, para mandar ao cliente de uma vez — o de outubro, o de novembro e o
// de dezembro que ficaram sem enviar. Nada se grava: cada boletim continua com o
// seu número, as suas OMs e o seu andamento. O papel diz que são vários, mostra
// quais e soma.

import { ordemDaReferencia } from "./arquivo.ts";
import { chaveDoCliente, type BoletimAtual } from "./medicoes.ts";

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

type Unificavel = Pick<BoletimAtual, "id" | "numero" | "cliente" | "base" | "referencia" | "documento" | "situacao"> &
  Partial<Pick<BoletimAtual, "contato" | "email" | "telefone" | "local_obra" | "fechado_em" | "modelo">>;

/** O que impede juntar: vazio quando dá. Mesmo cliente, ao menos dois, nenhum aberto. */
export function porQueNaoUnifica(boletins: Unificavel[]): string | null {
  if (boletins.length < 2) return "Escolha ao menos dois boletins.";
  const clientes = new Set(boletins.map((b) => chaveDoCliente(b.cliente)));
  if (clientes.size > 1) return "Os boletins são de clientes diferentes: o papel vai para um cliente só.";
  const abertos = boletins.filter((b) => b.situacao === "aberto");
  if (abertos.length)
    return `${abertos.map((b) => b.numero).join(", ")} ainda está em medição: feche antes de mandar ao cliente.`;
  return null;
}

/** Do mais antigo ao mais novo: o mês de referência, depois o Documento Nº. */
export function emOrdem<T extends Unificavel>(boletins: T[]): T[] {
  return [...boletins].sort(
    (a, b) =>
      ordemDaReferencia(a.referencia) - ordemDaReferencia(b.referencia) ||
      (a.documento ?? "").localeCompare(b.documento ?? "", undefined, { numeric: true }) ||
      a.id - b.id,
  );
}

/** O Documento Nº de cada um, ou o BM quando não tem: "13 · 14 · 15". */
export function documentosJuntos(boletins: Unificavel[]): string {
  return emOrdem(boletins)
    .map((b) => b.documento?.trim() || b.numero)
    .join(" · ");
}

/**
 * Os meses do papel: "OUTUBRO A DEZEMBRO / 2026" quando são seguidos no mesmo
 * ano, senão um por um ("OUTUBRO / 2026 · JANEIRO / 2027").
 */
export function mesesJuntos(boletins: Unificavel[]): string {
  const ordens = [...new Set(boletins.map((b) => ordemDaReferencia(b.referencia)).filter((o) => o > 0))].sort((a, b) => a - b);
  if (ordens.length === 0) return "";
  const rotulo = (o: number) => `${MESES[(o % 100) - 1]} / ${Math.floor(o / 100)}`;
  if (ordens.length === 1) return rotulo(ordens[0]);
  const seguidos = ordens.every((o, n) => n === 0 || o - ordens[n - 1] === 1);
  const mesmoAno = Math.floor(ordens[0] / 100) === Math.floor(ordens[ordens.length - 1] / 100);
  if (seguidos && mesmoAno) {
    return `${MESES[(ordens[0] % 100) - 1]} A ${rotulo(ordens[ordens.length - 1])}`;
  }
  return ordens.map(rotulo).join(" · ");
}

/**
 * O valor que vai no cabeçalho: o que mais se repete entre os boletins, e no
 * empate o do mais novo. O de dezembro escreveu "CAMPO GRANDE GSO" e "RUA DOS
 * LOMOEIROS"; os outros dois, "GSO - CAMPO GRANDE" e "RUA DOS LIMOEIROS".
 */
export function oQueMaisSeRepete(valores: (string | null | undefined)[]): string {
  const contagem = new Map<string, { n: number; ultimo: number; valor: string }>();
  valores.forEach((v, i) => {
    const t = v?.trim();
    if (!t) return;
    const k = t.toUpperCase();
    const c = contagem.get(k) ?? { n: 0, ultimo: -1, valor: t };
    c.n += 1;
    c.ultimo = i;
    c.valor = t;
    contagem.set(k, c);
  });
  const melhor = [...contagem.values()].sort((a, b) => b.n - a.n || b.ultimo - a.ultimo)[0];
  return melhor?.valor ?? "";
}

/** O cabeçalho do papel unificado, a partir dos boletins em ordem. */
export function cabecalhoUnificado(boletins: Unificavel[]) {
  const lista = emOrdem(boletins);
  const campo = (k: "base" | "contato" | "email" | "telefone" | "local_obra") => oQueMaisSeRepete(lista.map((b) => b[k]));
  return {
    documentos: documentosJuntos(lista),
    meses: mesesJuntos(lista),
    base: campo("base"),
    cliente: oQueMaisSeRepete(lista.map((b) => b.cliente)),
    contato: campo("contato"),
    email: campo("email"),
    telefone: campo("telefone"),
    local_obra: campo("local_obra"),
    modelo: oQueMaisSeRepete(lista.map((b) => b.modelo ?? null)) || null,
  };
}

/** O nome do PDF: "BM MANUTENÇÃO UNIFICADO - GSO - CAMPO GRANDE - Nº 13, 14, 15 - OUTUBRO A DEZEMBRO-2026". */
export function arquivoUnificado(boletins: Unificavel[]): string {
  const c = cabecalhoUnificado(boletins);
  return ["BM MANUTENÇÃO UNIFICADO", c.base || c.cliente, `Nº ${c.documentos.replace(/ · /g, ", ")}`, c.meses.replace(/ \/ /g, "/")]
    .filter(Boolean)
    .join(" - ")
    .replace(/[/\\:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ");
}

/**
 * A busca da tela de juntar: todas as palavras do que se digita aparecem no
 * nome da base, em qualquer ordem e sem pontuação — "GSO - CAMPO GRANDE"
 * acha a "CAMPO GRANDE GSO".
 */
export function baseCombina(base: string | null | undefined, termo: string): boolean {
  const palavras = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .split(/[^A-Z0-9]+/)
      .filter((p) => p && p !== "BASE");
  const procuradas = palavras(termo);
  if (procuradas.length === 0) return true;
  const tem = new Set(palavras(base ?? ""));
  return procuradas.every((p) => tem.has(p));
}
