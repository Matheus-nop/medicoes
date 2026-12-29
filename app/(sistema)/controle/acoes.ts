"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIAS, periodoDoMes, type Categoria } from "@/lib/medicoes/controle";
import { quemLanca } from "@/lib/medicoes/papeis";

export interface Resultado {
  ok: boolean;
  erro?: string;
  periodoId?: number;
  lancadas?: number;
}

function recado(erro: { code?: string; message: string }, oQue: string): string {
  // A manutenção do mês de início em diante vem dos boletins (0029).
  if (/manutencao_vem_dos_boletins/.test(erro.message)) {
    return "A manutenção deste mês vem dos boletins e não se digita. Lance só locação e indenização.";
  }
  // O recebimento trata o 42501 dele antes; aqui é o controle (a 0011).
  if (erro.code === "42501") {
    return `Seu usuário não pode ${oQue}: quem lança as medições é ${quemLanca("controle")}.`;
  }
  if (erro.code === "42P01") return "Falta aplicar a migração 0005_controle.sql no Supabase.";
  return `Não foi possível ${oQue}: ${erro.message}`;
}

function refazer() {
  revalidatePath("/controle");
  revalidatePath("/controle/lancar");
  revalidatePath("/controle/receber");
}

/**
 * O período de um mês. Já existindo, devolve o que existe: dois cliques em
 * "abrir outubro" não fazem dois outubros.
 */
export async function abrirPeriodo(cliente: string, anoMes: string): Promise<Resultado> {
  const c = cliente.trim();
  const p = periodoDoMes(anoMes);
  if (!c) return { ok: false, erro: "Diga de que cliente é o controle." };
  if (!p) return { ok: false, erro: "Escolha o mês." };

  const supabase = await createClient();
  const { data: existente } = await supabase
    .from("controle_periodos")
    .select("id")
    .eq("cliente", c)
    .eq("mes", p.mes)
    .maybeSingle();
  if (existente) return { ok: true, periodoId: existente.id as number };

  const { data, error } = await supabase
    .from("controle_periodos")
    .insert({ cliente: c, mes: p.mes, rotulo: p.rotulo })
    .select("id")
    .single();
  if (error) return { ok: false, erro: recado(error, "abrir o período") };
  refazer();
  return { ok: true, periodoId: data.id as number };
}

/** Uma região nova no controle do cliente — entra no fim da lista. */
export async function criarRegiao(cliente: string, nome: string): Promise<Resultado> {
  const c = cliente.trim();
  const n = nome.trim().toUpperCase().replace(/\s+/g, " ");
  if (!c || !n) return { ok: false, erro: "Diga o nome da região." };

  const supabase = await createClient();
  const { data: ultimas } = await supabase
    .from("controle_regioes")
    .select("ordem")
    .eq("cliente", c)
    .order("ordem", { ascending: false })
    .limit(1);
  const ordem = ((ultimas?.[0]?.ordem as number | undefined) ?? 0) + 1;

  const { error } = await supabase.from("controle_regioes").insert({ cliente: c, nome: n, ordem });
  if (error) {
    if (error.code === "23505") return { ok: false, erro: `A região ${n} já existe.` };
    return { ok: false, erro: recado(error, "criar a região") };
  }
  refazer();
  return { ok: true };
}

/**
 * Encerra a região a partir do mês (a INTERIOR, que deixou de existir): ela
 * some do lançamento desse mês em diante, e os meses de antes ficam como
 * estão. Com saldo a faturar, ela continua no lançamento até zerar. Não se
 * apaga: os valores dela são append-only e contam no histórico (0028).
 */
export async function encerrarRegiao(regiaoId: number, mes: string): Promise<Resultado> {
  const dia1 = `${mes.slice(0, 7)}-01`;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("controle_regioes")
    .update({ encerrada_em: dia1 })
    .eq("id", regiaoId)
    .select("id");
  if (error) {
    if (/encerrada_em/.test(error.message)) return { ok: false, erro: "Falta aplicar a migração 0028_regiao_encerrada.sql no Supabase." };
    return { ok: false, erro: recado(error, "encerrar a região") };
  }
  if (!data?.length) return { ok: false, erro: `Seu usuário não pode encerrar região: quem lança as medições é ${quemLanca("controle")}.` };
  refazer();
  return { ok: true };
}

/** Desfaz o encerramento: a região volta ao lançamento de todos os meses. */
export async function reabrirRegiao(regiaoId: number): Promise<Resultado> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("controle_regioes")
    .update({ encerrada_em: null })
    .eq("id", regiaoId)
    .select("id");
  if (error) return { ok: false, erro: recado(error, "reabrir a região") };
  if (!data?.length) return { ok: false, erro: `Seu usuário não pode reabrir região: quem lança as medições é ${quemLanca("controle")}.` };
  refazer();
  return { ok: true };
}

export interface CelulaLancada {
  regiaoId: number;
  categoria: Categoria;
  medido: number;
  faturado: number;
}

/**
 * Grava o que mudou na grade. Append-only: cada célula que mudou vira uma
 * linha nova, e a antiga fica na história. A tela manda só as que mudaram.
 */
export async function lancar(
  periodoId: number,
  celulas: CelulaLancada[],
  /** Por que se lançou — vai em todas as células (a compensação da importação). */
  observacao?: string,
): Promise<Resultado> {
  const validas = celulas.filter(
    (c) =>
      CATEGORIAS.includes(c.categoria) &&
      Number.isFinite(c.medido) &&
      Number.isFinite(c.faturado),
  );
  if (validas.length === 0) return { ok: false, erro: "Nada mudou." };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, erro: "Sessão expirada. Entre de novo." };

  const { error } = await supabase.from("controle_valores").insert(
    validas.map((c) => ({
      periodo_id: periodoId,
      regiao_id: c.regiaoId,
      categoria: c.categoria,
      medido: Math.round(c.medido * 100) / 100,
      faturado: Math.round(c.faturado * 100) / 100,
      observacao: observacao?.trim() || null,
      quem: auth.user!.id,
    })),
  );
  if (error) return { ok: false, erro: recado(error, "lançar os valores") };
  refazer();
  return { ok: true, lancadas: validas.length };
}

/* ── O recebimento (financeiro) ────────────────────────────── */

/**
 * O mês em que o recebimento do cliente passa a ser acompanhado. Antes dele
 * nada conta — o histórico não tem o que foi recebido. Financeiro e diretoria.
 */
export async function definirInicio(cliente: string, anoMes: string): Promise<Resultado> {
  const p = periodoDoMes(anoMes);
  if (!cliente.trim() || !p) return { ok: false, erro: "Escolha o mês de início." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const { error } = await supabase
    .from("controle_recebimento_inicio")
    .insert({ cliente: cliente.trim(), mes: p.mes, quem: auth.user.id });
  if (error) {
    if (error.code === "42501") return { ok: false, erro: "Só o financeiro e a diretoria definem o início." };
    if (error.code === "42P01") return { ok: false, erro: "Falta aplicar a migração 0007_recebimento.sql no Supabase." };
    return { ok: false, erro: recado(error, "definir o início") };
  }
  refazer();
  return { ok: true };
}

export interface RecebimentoLancado {
  regiaoId: number;
  categoria: Categoria;
  recebido: number;
  abertura: number;
}

/** Grava o que mudou no recebimento. Append-only, como o resto. */
export async function lancarRecebimentos(
  periodoId: number,
  celulas: RecebimentoLancado[],
): Promise<Resultado> {
  const validas = celulas.filter(
    (c) => CATEGORIAS.includes(c.categoria) && Number.isFinite(c.recebido) && Number.isFinite(c.abertura),
  );
  if (validas.length === 0) return { ok: false, erro: "Nada mudou." };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, erro: "Sessão expirada. Entre de novo." };
  const { error } = await supabase.from("controle_recebimentos").insert(
    validas.map((c) => ({
      periodo_id: periodoId,
      regiao_id: c.regiaoId,
      categoria: c.categoria,
      recebido: Math.round(c.recebido * 100) / 100,
      abertura: Math.round(c.abertura * 100) / 100,
      quem: auth.user!.id,
    })),
  );
  if (error) {
    if (error.code === "42501") return { ok: false, erro: "Só o financeiro e a diretoria lançam recebimento." };
    return { ok: false, erro: recado(error, "lançar os recebimentos") };
  }
  refazer();
  return { ok: true, lancadas: validas.length };
}
