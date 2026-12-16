// Pendentes de faturamento: o que já foi medido e ainda não virou nota.
//
// Nada aqui se grava. A lista sai da situação de cada boletim — a OM de BM
// FECHADO ou ENVIADO que não foi marcada como faturada (uma a uma, a 0004, ou
// o boletim inteiro). O BM aberto ainda é prévia e não entra; o faturado já
// saiu. É por isso que o relatório só fica certo se o time andar o BM na hora.

import { chaveDaFicha, ordemDaReferencia, rotuloDaReferencia, type Vinculo } from "./arquivo.ts";
import { regionalDoBoletim, type Base } from "./bases.ts";
import { chaveDoCliente, dataDaOm, documentoDoBoletim, type BoletimAtual, type ItemDoBoletim } from "./medicoes.ts";

export type SituacaoPendente = "fechado" | "enviado";

export const ROTULO_PENDENTE: Record<SituacaoPendente, string> = {
  fechado: "Fechado, não enviado",
  enviado: "Enviado, esperando nota",
};

/** Uma OM pendente, com o que o relatório precisa do boletim dela. */
export interface OmPendente {
  boletim_id: number;
  numero: string;
  documento: string;
  cliente: string;
  base: string;
  regional: string;
  /** `ordemDaReferencia` do mês do boletim: 202610. Zero é sem mês. */
  mes: number;
  situacao: SituacaoPendente;
  /** Desde quando o BM está nesta situação. */
  desde: string | null;
  om: string;
  om_retirada: string | null;
  recibo_entrega: string | null;
  patrimonio: string | null;
  equipamento: string;
  tipo: string;
  /** A chegada da máquina, ou a abertura da OM. */
  data: string | null;
  valor: number;
}

/** O recorte da tela, como vem do endereço. */
export interface FiltroDosPendentes {
  /** A chave da ficha do cliente (`chaveDaFicha`). Vazio é todos. */
  cliente: string;
  /** A regional. `null` é todas; "" é a base sem regional. */
  regional: string | null;
  /** De e até, em `ordemDaReferencia` (202603). Zero é sem limite. */
  de: number;
  ate: number;
}

/**
 * O tipo da máquina, para o resumo por tipo: o que o nome do Sisloc diz, sem
 * marca nem modelo. "BOMBA SUBMERSIVEL 2\" TSURUMI" é "Bomba submersível". O
 * que nenhuma palavra reconhece fica com a primeira palavra do nome.
 */
const TIPOS: [RegExp, string][] = [
  [/GERADOR/, "Gerador"],
  [/MANGOTE/, "Bomba de mangote"],
  [/SUBMERS/, "Bomba submersível"],
  [/BOMBA/, "Bomba"],
  [/MOTOVIBRADOR|VIBRADOR DE IMERS|MOTOR VIBRADOR/, "Motovibrador"],
  [/CORTADORA\s+(DE\s+)?PISO/, "Cortadora de piso"],
  [/CORTADORA/, "Cortadora manual"],
  [/COMPACTADOR|SAPO|PLACA VIBRAT/, "Compactador de solo"],
  [/MARTELETE/, "Martelete"],
  [/MARTELO|ROMPEDOR/, "Martelo rompedor"],
  [/BETONEIRA/, "Betoneira"],
  [/RO[CÇ]ADEIRA/, "Roçadeira"],
  [/SERRA/, "Serra"],
  [/ESMERILHADEIRA|LIXADEIRA/, "Esmerilhadeira"],
  [/FURADEIRA/, "Furadeira"],
  [/SOLDA/, "Máquina de solda"],
  [/COMPRESSOR/, "Compressor"],
  [/LAVADORA|JATO/, "Lavadora de alta pressão"],
  [/TORRE DE ILUMINA|REFLETOR/, "Iluminação"],
];

export function tipoDoEquipamento(nome: string | null | undefined): string {
  const t = (nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return "Sem equipamento";
  for (const [re, tipo] of TIPOS) if (re.test(t)) return tipo;
  const primeira = t.split(" ")[0];
  return primeira.charAt(0) + primeira.slice(1).toLowerCase();
}

/** O BM conta como pendente? Só o fechado e o enviado. */
export const pendente = (s: string): s is SituacaoPendente => s === "fechado" || s === "enviado";

/**
 * As OMs pendentes dos boletins: de BM fechado ou enviado e não faturadas.
 * A OM de valor zero fica de fora — não há o que faturar nela.
 */
export function pendentesDosBoletins(
  boletins: BoletimAtual[],
  oms: (Pick<
    ItemDoBoletim,
    "om" | "om_retirada" | "recibo_entrega" | "patrimonio" | "equipamento" | "chegada_em" | "aberta_em" | "valor" | "faturada"
  > & { boletim_id: number })[],
  bases: Pick<Base, "cliente" | "nome" | "regional" | "apelidos">[] = [],
): OmPendente[] {
  const porId = new Map(boletins.filter((b) => pendente(b.situacao)).map((b) => [b.id, b]));
  const regionalDe = new Map<number, string>();
  const linhas: OmPendente[] = [];
  for (const i of oms) {
    const b = porId.get(i.boletim_id);
    if (!b || i.faturada || !(Number(i.valor) > 0)) continue;
    if (!regionalDe.has(b.id)) regionalDe.set(b.id, regionalDoBoletim(b, bases).toUpperCase());
    linhas.push({
      boletim_id: b.id,
      numero: b.numero,
      documento: documentoDoBoletim(b),
      cliente: b.cliente,
      base: b.base?.trim() || "Sem base",
      regional: regionalDe.get(b.id) ?? "",
      mes: ordemDaReferencia(b.referencia),
      situacao: b.situacao as SituacaoPendente,
      desde: b.situacao_em,
      om: i.om,
      om_retirada: i.om_retirada,
      recibo_entrega: i.recibo_entrega,
      patrimonio: i.patrimonio,
      equipamento: (i.equipamento ?? "").replace(/\s+/g, " ").trim(),
      tipo: tipoDoEquipamento(i.equipamento),
      data: dataDaOm(i),
      valor: Number(i.valor),
    });
  }
  return linhas.sort(
    (a, b) =>
      (a.mes || 1e9) - (b.mes || 1e9) ||
      (a.regional === "" ? 1 : 0) - (b.regional === "" ? 1 : 0) ||
      a.regional.localeCompare(b.regional) ||
      a.base.localeCompare(b.base, "pt-BR") ||
      a.numero.localeCompare(b.numero) ||
      (a.data ?? "").localeCompare(b.data ?? "") ||
      a.om.localeCompare(b.om),
  );
}

/** A linha cai no recorte? */
export function noRecorte(l: OmPendente, f: FiltroDosPendentes, vinculos: Vinculo[] = []): boolean {
  if (f.cliente && chaveDaFicha(l.cliente, vinculos) !== f.cliente) return false;
  if (f.regional !== null && l.regional !== f.regional.toUpperCase()) return false;
  if (f.de && l.mes && l.mes < f.de) return false;
  if (f.ate && l.mes && l.mes > f.ate) return false;
  return true;
}

/** "202610" → 202610; o que não for mês vira zero (sem limite). */
export function mesDoEndereco(v: string | null | undefined): number {
  const m = /^(\d{4})(\d{2})$/.exec((v ?? "").trim());
  if (!m) return 0;
  const mes = Number(m[2]);
  return mes >= 1 && mes <= 12 ? Number(v) : 0;
}

/** Os clientes que têm pendente, um por ficha, com o nome do vínculo quando há. */
export function clientesDosPendentes(
  linhas: Pick<OmPendente, "cliente" | "valor">[],
  vinculos: Vinculo[] = [],
): { chave: string; nome: string; valor: number }[] {
  const fichas = new Map<string, { chave: string; nome: string; valor: number }>();
  for (const l of linhas) {
    const chave = chaveDaFicha(l.cliente, vinculos);
    const v = vinculos.find((x) => chaveDoCliente(x.nome) === chaveDoCliente(l.cliente));
    const f = fichas.get(chave) ?? { chave, nome: v?.cliente ?? l.cliente, valor: 0 };
    f.valor += l.valor;
    fichas.set(chave, f);
  }
  return [...fichas.values()].sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome));
}

export interface Soma {
  oms: number;
  bms: number;
  valor: number;
}

export interface ResumoDosPendentes extends Soma {
  /** O mês mais antigo com pendente (zero quando só há BM sem mês). */
  maisAntigo: number;
  porMes: (Soma & { mes: number; rotulo: string })[];
  porRegional: (Soma & { regional: string; bases: (Soma & { base: string })[] })[];
  porSituacao: (Soma & { situacao: SituacaoPendente })[];
  porTipo: (Soma & { tipo: string })[];
}

const centavos = (v: number) => Math.round(v * 100) / 100;

function somar<K>(linhas: OmPendente[], chave: (l: OmPendente) => K): Map<K, Soma & { ids: Set<number> }> {
  const m = new Map<K, Soma & { ids: Set<number> }>();
  for (const l of linhas) {
    const k = chave(l);
    const s = m.get(k) ?? { oms: 0, bms: 0, valor: 0, ids: new Set<number>() };
    s.oms += 1;
    s.valor += l.valor;
    s.ids.add(l.boletim_id);
    s.bms = s.ids.size;
    m.set(k, s);
  }
  return m;
}

const limpa = (s: Soma & { ids: Set<number> }): Soma => ({ oms: s.oms, bms: s.bms, valor: centavos(s.valor) });

/**
 * O resumo do recorte: o total, por mês (do mais antigo ao mais novo), por
 * regional e base (na ordem das regiões do controle; sem regional por
 * último), por situação e por tipo (do maior valor ao menor).
 */
export function resumoDosPendentes(linhas: OmPendente[], ordemDasRegionais: string[] = []): ResumoDosPendentes {
  const total = limpa(somar(linhas, () => 0).get(0) ?? { oms: 0, bms: 0, valor: 0, ids: new Set() });
  const meses = [...somar(linhas, (l) => l.mes)].sort((a, b) => (a[0] || 1e9) - (b[0] || 1e9));
  const posicao = (r: string) => {
    const i = ordemDasRegionais.findIndex((o) => o.toUpperCase() === r);
    return r === "" ? 1e6 : i < 0 ? 1e5 : i;
  };
  const regionais = [...somar(linhas, (l) => l.regional)].sort(
    (a, b) => posicao(a[0]) - posicao(b[0]) || a[0].localeCompare(b[0]),
  );
  return {
    ...total,
    maisAntigo: meses.find(([m]) => m > 0)?.[0] ?? 0,
    porMes: meses.map(([mes, s]) => ({ mes, rotulo: rotuloDaReferencia(mes), ...limpa(s) })),
    porRegional: regionais.map(([regional, s]) => ({
      regional,
      ...limpa(s),
      bases: [...somar(linhas.filter((l) => l.regional === regional), (l) => l.base)]
        .sort((a, b) => b[1].valor - a[1].valor || a[0].localeCompare(b[0], "pt-BR"))
        .map(([base, x]) => ({ base, ...limpa(x) })),
    })),
    porSituacao: (["fechado", "enviado"] as const)
      .map((situacao) => {
        const s = somar(linhas.filter((l) => l.situacao === situacao), () => 0).get(0);
        return s ? { situacao, ...limpa(s) } : null;
      })
      .filter((x) => x !== null),
    porTipo: [...somar(linhas, (l) => l.tipo)]
      .sort((a, b) => b[1].valor - a[1].valor || a[0].localeCompare(b[0], "pt-BR"))
      .map(([tipo, s]) => ({ tipo, ...limpa(s) })),
  };
}

/** Os boletins do recorte, mês a mês e base a base, cada um com as suas OMs. */
export function boletinsDosPendentes(linhas: OmPendente[]): {
  mes: number;
  rotulo: string;
  valor: number;
  boletins: { boletim_id: number; numero: string; documento: string; base: string; regional: string; situacao: SituacaoPendente; desde: string | null; valor: number; oms: OmPendente[] }[];
}[] {
  const meses = new Map<number, Map<number, OmPendente[]>>();
  for (const l of linhas) {
    const m = meses.get(l.mes) ?? new Map<number, OmPendente[]>();
    m.set(l.boletim_id, [...(m.get(l.boletim_id) ?? []), l]);
    meses.set(l.mes, m);
  }
  return [...meses]
    .sort((a, b) => (a[0] || 1e9) - (b[0] || 1e9))
    .map(([mes, bms]) => {
      const boletins = [...bms.values()].map((oms) => ({
        boletim_id: oms[0].boletim_id,
        numero: oms[0].numero,
        documento: oms[0].documento,
        base: oms[0].base,
        regional: oms[0].regional,
        situacao: oms[0].situacao,
        desde: oms[0].desde,
        valor: centavos(oms.reduce((t, o) => t + o.valor, 0)),
        oms,
      }));
      return {
        mes,
        rotulo: rotuloDaReferencia(mes),
        valor: centavos(boletins.reduce((t, b) => t + b.valor, 0)),
        boletins,
      };
    });
}

/** Dias inteiros desde uma data, contra hoje. Nulo quando não há data. */
export function diasDesde(iso: string | null | undefined, hoje: Date = new Date()): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((hoje.getTime() - d.getTime()) / 86_400_000));
}

/**
 * O BM fechado e não enviado há mais de 10 dias — o calendário do time é
 * fechar até o dia 5 e enviar até o dia 10. Ou foi e ninguém marcou, ou está
 * parado: os dois pedem alguém.
 */
export const DIAS_PARA_ENVIAR = 10;

export function atrasadoParaEnviar(l: Pick<OmPendente, "situacao" | "desde">, hoje: Date = new Date()): boolean {
  return l.situacao === "fechado" && (diasDesde(l.desde, hoje) ?? 0) > DIAS_PARA_ENVIAR;
}

/** O endereço do recorte: `?cliente=&regional=&de=&ate=`, só o que tem valor. */
export function enderecoDoRecorte(f: FiltroDosPendentes): string {
  const p = new URLSearchParams();
  if (f.cliente) p.set("cliente", f.cliente);
  if (f.regional !== null) p.set("regional", f.regional);
  if (f.de) p.set("de", String(f.de));
  if (f.ate) p.set("ate", String(f.ate));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** O recorte, lido do endereço. */
export function recorteDoEndereco(q: { cliente?: string; regional?: string; de?: string; ate?: string }): FiltroDosPendentes {
  return {
    cliente: (q.cliente ?? "").trim(),
    regional: q.regional === undefined ? null : q.regional.trim().toUpperCase(),
    de: mesDoEndereco(q.de),
    ate: mesDoEndereco(q.ate),
  };
}

/**
 * O período do relatório, para o papel e o nome do arquivo: o que se escolheu
 * no recorte, ou, sem escolha, do mês mais antigo com pendente ao mais novo.
 */
export function periodoDoRecorte(f: Pick<FiltroDosPendentes, "de" | "ate">, meses: number[]): string {
  const comMes = meses.filter((m) => m > 0);
  const de = f.de || (comMes.length ? Math.min(...comMes) : 0);
  const ate = f.ate || (comMes.length ? Math.max(...comMes) : 0);
  if (!de && !ate) return "Todos os meses";
  if (!de) return `até ${rotuloDaReferencia(ate)}`;
  if (!ate) return `desde ${rotuloDaReferencia(de)}`;
  return de === ate ? rotuloDaReferencia(de) : `${rotuloDaReferencia(de)} a ${rotuloDaReferencia(ate)}`;
}
