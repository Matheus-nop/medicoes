import { createClient } from "@/lib/supabase/server";
import { chaveDaFicha, ordemDaReferencia, type Vinculo } from "@/lib/medicoes/arquivo";
import { acharFicha, fichaCompleta, type Base } from "@/lib/medicoes/bases";
import { CLIENTE_PADRAO } from "@/lib/medicoes/controle";
import {
  separarPatrimonio,
  type AjusteDaMedicao,
  type BaseDaPlanilha,
  type BmNaMedicao,
  type ItemDeLocacao,
} from "@/lib/medicoes/locacao";
import { chaveDoCliente, dataDaOm, documentoDoBoletim } from "@/lib/medicoes/medicoes";

type Cliente = Awaited<ReturnType<typeof createClient>>;

export interface MedicaoDeLocacao {
  id: number;
  cliente: string;
  mes: string;
  contratante: string | null;
  obra: string | null;
  contrato_juridico: string | null;
  contrato_sistemico: string | null;
  superintendencia: string | null;
  observacao: string | null;
  criado_em: string;
  /** Vazio, aberta. Fechada, nada entra nem sai (0025). */
  fechada_em: string | null;
  fechada_por: string | null;
}

export interface BoletimImportado {
  id: number;
  medicao_id: number;
  base_id: number | null;
  base_nome: string;
  entrega: string;
  cod_docto: string | null;
  fichas: string[];
  periodo_inicio: string;
  periodo_fim: string;
  total_sisloc: number | null;
  arquivo: string | null;
  importado_em: string;
  importado_por_nome: string;
}

export type ItemGravado = ItemDeLocacao & { id: number; boletim_id: number; ordem: number; coordenador: string | null };

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * Lê tudo, de mil em mil: o Supabase devolve no máximo mil linhas por vez, e
 * um mês do VCG passa disso com os acessórios.
 */
async function lerTudo<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    tudo.push(...(data ?? []));
    if (!data || data.length < 1000) return tudo;
  }
}

export type CargaDaLista =
  | {
      ok: true;
      medicoes: (MedicaoDeLocacao & { boletins: number; total: number })[];
      clientes: string[];
      /** O cadastro, para o seletor de base da importação. */
      bases: Base[];
      /** Os nomes de cliente ligados (0012): o grupo em que a ficha se procura. */
      vinculos: Vinculo[];
    }
  | { ok: false; erro: string; faltaMigracao: boolean };

/** As medições de locação, da mais nova para a mais antiga, e os clientes que a casa já usa. */
export async function carregarMedicoes(): Promise<CargaDaLista> {
  const supabase = await createClient();
  const [medicoes, boletins, regioes, bases, vinc] = await Promise.all([
    supabase.from("locacao_medicoes").select("*").order("mes", { ascending: false }),
    supabase.from("locacao_boletins").select("medicao_id, total_sisloc"),
    supabase.from("controle_regioes").select("cliente"),
    supabase.from("bases").select("*").order("nome"),
    supabase.from("vinculos_de_cliente").select("nome, cliente"),
  ]);
  const erro = medicoes.error ?? boletins.error;
  if (erro) return { ok: false, erro: erro.message, faltaMigracao: erro.code === "42P01" };
  const por = new Map<number, { boletins: number; total: number }>();
  for (const b of (boletins.data ?? []) as { medicao_id: number; total_sisloc: unknown }[]) {
    const t = por.get(b.medicao_id) ?? { boletins: 0, total: 0 };
    t.boletins += 1;
    t.total += Number(b.total_sisloc ?? 0);
    por.set(b.medicao_id, t);
  }
  const clientes = [
    ...new Set([CLIENTE_PADRAO, ...((regioes.data ?? []) as { cliente: string }[]).map((r) => r.cliente)]),
  ];
  return {
    ok: true,
    medicoes: ((medicoes.data ?? []) as MedicaoDeLocacao[]).map((m) => ({ ...m, ...(por.get(m.id) ?? { boletins: 0, total: 0 }) })),
    clientes,
    bases: (bases.data ?? []) as Base[],
    vinculos: (vinc.error ? [] : (vinc.data ?? [])) as Vinculo[],
  };
}

export type CargaDaMedicao =
  | {
      ok: true;
      medicao: MedicaoDeLocacao;
      boletins: (BoletimImportado & { base: (Base & BaseDaPlanilha) | null })[];
      itens: ItemGravado[];
      /** As bases que vieram no mês anterior e não neste. */
      faltando: string[];
      /** Os boletins de manutenção apresentados no mês, com a base do cadastro. */
      manutencao: { valor: number; base: (Base & BaseDaPlanilha) | null; nome: string }[];
      /**
       * Os BMs de manutenção que a faturista incluiu (0024), com as OMs. Quando
       * há algum, a manutenção da planilha são eles, um por linha com o total; sem nenhum,
       * a soma automática dos boletins do mês (`manutencao`).
       */
      bms: (BmNaMedicao & {
        boletim_id: number;
        cliente: string;
        situacao: string;
        valor: number;
        arquivo: string | null;
        /** A ficha que o time escolheu para o BM nesta medição (0027); vazio, a que o nome acha. */
        fichaEscolhida: number | null;
      })[];
      bases: Base[];
      /**
       * O mês do cliente está dividido em mais de uma medição (uma por
       * superintendência, 0025). Aí a soma automática dos boletins de
       * manutenção do mês não vale: ela cairia inteira em cada uma.
       */
      separada: boolean;
      /** Quem fechou a medição, quando está fechada. */
      fechadaPorNome: string | null;
      /** Os nomes de cliente ligados (0012): o grupo em que a ficha se procura. */
      vinculos: Vinculo[];
      /** Os descontos e acréscimos (0026), na ordem em que entraram. Sem a 0026, nenhum. */
      ajustes: (AjusteDaMedicao & { id: number })[];
    }
  | { ok: false; erro: string; naoExiste?: boolean };

export async function carregarMedicao(id: number): Promise<CargaDaMedicao> {
  const supabase: Cliente = await createClient();
  const { data: medicao, error } = await supabase.from("locacao_medicoes").select("*").eq("id", id).maybeSingle();
  if (error) return { ok: false, erro: error.message };
  if (!medicao) return { ok: false, erro: "Medição não encontrada.", naoExiste: true };
  const m = medicao as MedicaoDeLocacao;

  const [boletins, bases, anterior, doMes, manut, vinc] = await Promise.all([
    supabase.from("locacao_boletins").select("*").eq("medicao_id", id).order("base_nome"),
    supabase.from("bases").select("*"),
    supabase
      .from("locacao_medicoes")
      .select("id, cliente, superintendencia")
      .lt("mes", m.mes)
      .order("mes", { ascending: false })
      .limit(60),
    supabase.from("locacao_medicoes").select("id, cliente").eq("mes", m.mes).neq("id", m.id),
    supabase.from("boletins_atual").select("cliente, base, referencia, valor, situacao"),
    // O boletim tem o nome do Sisloc, e a medição o do controle: o vínculo (0012) junta.
    supabase.from("vinculos_de_cliente").select("nome, cliente"),
  ]);
  const vinculos = (vinc.error ? [] : (vinc.data ?? [])) as Vinculo[];
  const chaveDoMeu = chaveDaFicha(m.cliente, vinculos);
  if (boletins.error) return { ok: false, erro: boletins.error.message };
  const cadastro = (bases.data ?? []) as Base[];
  // A ficha de uma base no cadastro: pelo nome (ou outro nome) dentro do
  // GRUPO do cliente — os nomes de cliente ligados pelo vínculo, porque a
  // AEGEA aparece no Sisloc com cinco nomes e a mesma base tem ficha em mais
  // de um —, ficando com a completa (`acharFicha`).
  const grupoDe = (c: string) => chaveDaFicha(c, vinculos);
  const daBase = (nome: string, cliente = m.cliente) =>
    acharFicha(cadastro, cliente, nome, grupoDe) as (Base & BaseDaPlanilha) | null;
  const porId = (id: number | null | undefined) =>
    id ? ((cadastro.find((x) => x.id === id) as (Base & BaseDaPlanilha) | undefined) ?? null) : null;
  // A ficha que alguém escolheu manda — a não ser que esteja incompleta e a
  // do nome esteja completa (a duplicada que a importação criou vazia).
  const fichaEscolhida = (id: number | null | undefined, nome: string, cliente = m.cliente) => {
    const escolhida = porId(id);
    if (escolhida && fichaCompleta(escolhida)) return escolhida;
    const pelaNome = daBase(nome, cliente);
    return pelaNome && fichaCompleta(pelaNome) ? pelaNome : (escolhida ?? pelaNome);
  };

  const lista = (boletins.data ?? []) as BoletimImportado[];
  const quem = [
    ...new Set([...lista.map((b) => (b as unknown as { importado_por: string }).importado_por), ...(m.fechada_por ? [m.fechada_por] : [])]),
  ];
  const { data: perfis } = quem.length ? await supabase.from("perfis").select("id, nome").in("id", quem) : { data: [] };
  const nome = new Map((perfis ?? []).map((p: { id: string; nome: string }) => [p.id, p.nome]));

  const ids = lista.map((b) => b.id);
  let itens: ItemGravado[] = [];
  try {
    itens = ids.length
      ? (
          await lerTudo((de, ate) =>
            supabase.from("locacao_itens").select("*").in("boletim_id", ids).order("boletim_id").order("ordem").range(de, ate),
          )
        ).map((i) => {
          const x = i as Record<string, unknown>;
          // O boletim importado antes de o leitor separar o patrimônio que
          // quebrou de linha guardou "NOME (24093-207)" sem patrimônio.
          const nome = !x.patrimonio ? separarPatrimonio(String(x.equipamento ?? "")) : null;
          return {
            ...(x as unknown as ItemGravado),
            ...(nome?.patrimonio ? nome : {}),
            qtde: Number(x.qtde),
            valor_base: Number(x.valor_base),
            valor_total: Number(x.valor_total),
          };
        })
      : [];
  } catch (e) {
    return { ok: false, erro: (e as Error).message };
  }

  // O mês anterior do mesmo cliente e da mesma superintendência: as bases
  // que vieram lá e não aqui.
  let faltando: string[] = [];
  const doCliente = ((anterior.data ?? []) as { id: number; cliente: string; superintendencia: string | null }[]).find(
    (x) =>
      chaveDoCliente(x.cliente) === chaveDoCliente(m.cliente) &&
      chaveDoCliente(x.superintendencia ?? "") === chaveDoCliente(m.superintendencia ?? ""),
  );
  if (doCliente) {
    const { data: antes } = await supabase.from("locacao_boletins").select("base_nome").eq("medicao_id", doCliente.id);
    const aqui = new Set(lista.map((b) => chaveDoCliente(b.base_nome)));
    faltando = [...new Set(((antes ?? []) as { base_nome: string }[]).map((b) => b.base_nome))].filter(
      (b) => !aqui.has(chaveDoCliente(b)),
    );
  }

  const { data: ajustesLidos, error: ea } = await supabase
    .from("locacao_ajustes")
    .select("id, tipo, descricao, forma, valor")
    .eq("medicao_id", id)
    .order("id");
  const ajustes = ea
    ? []
    : ((ajustesLidos ?? []) as (AjusteDaMedicao & { id: number; valor: unknown })[]).map((a) => ({ ...a, valor: Number(a.valor) }));

  const separada = ((doMes.data ?? []) as { cliente: string }[]).some((x) => chaveDoCliente(x.cliente) === chaveDoCliente(m.cliente));
  const ref = Number(m.mes.slice(0, 4)) * 100 + Number(m.mes.slice(5, 7));
  const manutencao = separada ? [] : ((manut.data ?? []) as { cliente: string; base: string | null; referencia: string | null; valor: unknown; situacao: string }[])
    .filter(
      (b) =>
        chaveDaFicha(b.cliente, vinculos) === chaveDoMeu &&
        ordemDaReferencia(b.referencia) === ref &&
        b.situacao !== "aberto",
    )
    .map((b) => ({ valor: Number(b.valor ?? 0), base: daBase(b.base ?? "", b.cliente), nome: b.base ?? "Sem base" }));

  // Os BMs incluídos, com as OMs deles. Sem a 0024, nenhum.
  let bms: Extract<CargaDaMedicao, { ok: true }>["bms"] = [];
  // A ficha escolhida para o BM (0027); sem a 0027, só o que o nome acha.
  let lidosDosBms = await supabase.from("locacao_manutencoes").select("boletim_id, arquivo, base_id").eq("medicao_id", id);
  if (lidosDosBms.error) {
    lidosDosBms = (await supabase.from("locacao_manutencoes").select("boletim_id, arquivo").eq("medicao_id", id)) as typeof lidosDosBms;
  }
  const { data: incluidos, error: ei } = lidosDosBms;
  if (!ei && incluidos?.length) {
    const ids = (incluidos as { boletim_id: number }[]).map((x) => x.boletim_id);
    const [info, oms] = await Promise.all([
      supabase.from("boletins_atual").select("id, numero, referencia, documento, base, cliente, situacao, valor").in("id", ids),
      supabase
        .from("boletim_oms")
        .select("boletim_id, om, patrimonio, equipamento, chegada_em, aberta_em, valor")
        .in("boletim_id", ids)
        .order("om"),
    ]);
    const arquivo = new Map((incluidos as { boletim_id: number; arquivo: string | null }[]).map((x) => [x.boletim_id, x.arquivo]));
    const escolha = new Map((incluidos as { boletim_id: number; base_id?: number | null }[]).map((x) => [x.boletim_id, x.base_id ?? null]));
    bms = ((info.data ?? []) as { id: number; numero: string; referencia: string | null; documento: string | null; base: string | null; cliente: string; situacao: string; valor: unknown }[])
      .map((b) => ({
        boletim_id: b.id,
        cliente: b.cliente,
        documento: documentoDoBoletim(b),
        base_nome: b.base ?? "Sem base",
        base: fichaEscolhida(escolha.get(b.id), b.base ?? "", b.cliente),
        fichaEscolhida: escolha.get(b.id) ?? null,
        situacao: b.situacao,
        valor: Number(b.valor ?? 0),
        arquivo: arquivo.get(b.id) ?? null,
        oms: ((oms.data ?? []) as { boletim_id: number; om: string; patrimonio: string | null; equipamento: string | null; chegada_em: string | null; aberta_em: string | null; valor: unknown }[])
          .filter((o) => o.boletim_id === b.id)
          .map((o) => ({ om: o.om, patrimonio: o.patrimonio, equipamento: o.equipamento, data: dataDaOm(o), valor: Number(o.valor ?? 0) })),
      }))
      .sort((a, b) => (a.base?.bloco ?? "").localeCompare(b.base?.bloco ?? "") || a.base_nome.localeCompare(b.base_nome));
  }

  return {
    ok: true,
    medicao: m,
    bms,
    boletins: lista.map((b) => ({
      ...b,
      total_sisloc: n(b.total_sisloc),
      importado_por_nome: nome.get((b as unknown as { importado_por: string }).importado_por) ?? "—",
      base: fichaEscolhida(b.base_id, b.base_nome),
    })),
    itens,
    faltando,
    manutencao,
    bases: cadastro,
    separada,
    fechadaPorNome: m.fechada_por ? (nome.get(m.fechada_por) ?? "—") : null,
    vinculos,
    ajustes,
  };
}
