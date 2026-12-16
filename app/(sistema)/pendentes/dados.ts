import { createClient } from "@/lib/supabase/server";
import type { Vinculo } from "@/lib/medicoes/arquivo";
import type { Base } from "@/lib/medicoes/bases";
import { situacaoLida, type BoletimAtual, type ItemDoBoletim } from "@/lib/medicoes/medicoes";
import {
  clientesDosPendentes,
  noRecorte,
  pendentesDosBoletins,
  resumoDosPendentes,
  type FiltroDosPendentes,
  type OmPendente,
  type ResumoDosPendentes,
} from "@/lib/medicoes/pendentes";

export type CargaDosPendentes =
  | {
      ok: true;
      /** As do recorte. */
      linhas: OmPendente[];
      resumo: ResumoDosPendentes;
      /** Os clientes com pendente, em qualquer recorte — para o seletor. */
      clientes: { chave: string; nome: string; valor: number }[];
      /** As regionais com pendente no cliente escolhido, na ordem do controle. */
      regionais: string[];
      /** Os meses com pendente no cliente escolhido, do mais antigo ao mais novo. */
      meses: number[];
      /** O nome do cliente escolhido, como a ficha escreve. Vazio é todos. */
      nomeDoCliente: string;
    }
  | { ok: false; erro: string };

/**
 * Os pendentes de faturamento: os boletins fechados e enviados e as OMs deles
 * que não foram marcadas como faturadas. A conta é de `lib/medicoes/pendentes.ts`.
 */
export async function carregarPendentes(f: FiltroDosPendentes): Promise<CargaDosPendentes> {
  const supabase = await createClient();
  const [boletins, bases, vinculos, regioes] = await Promise.all([
    supabase.from("boletins_atual").select("*").in("situacao", ["fechado", "enviado"]),
    supabase.from("bases").select("*"),
    supabase.from("vinculos_de_cliente").select("id, nome, cliente"),
    supabase.from("controle_regioes").select("nome, ordem").order("ordem"),
  ]);
  if (boletins.error) return { ok: false, erro: boletins.error.message };

  const lista = ((boletins.data ?? []) as BoletimAtual[]).map((b) => ({
    ...b,
    situacao: situacaoLida(b.situacao),
    valor: Number(b.valor),
    faturado: Number(b.faturado ?? 0),
    custo: null,
  }));

  // As OMs, em lotes: o filtro `in` vai no endereço, e o endereço tem limite.
  const ids = lista.map((b) => b.id);
  const oms: (ItemDoBoletim & { boletim_id: number })[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase
      .from("boletim_oms_atual")
      .select("boletim_id, om, om_retirada, recibo_entrega, patrimonio, equipamento, chegada_em, aberta_em, valor, faturada")
      .in("boletim_id", ids.slice(i, i + 150))
      .eq("faturada", false);
    if (error) return { ok: false, erro: error.message };
    oms.push(...((data ?? []) as (ItemDoBoletim & { boletim_id: number })[]));
  }

  const juntos = vinculos.error ? [] : ((vinculos.data ?? []) as Vinculo[]);
  const ordem = [
    ...new Set(((regioes.data ?? []) as { nome: string }[]).map((r) => r.nome.trim().toUpperCase())),
  ];
  const todas = pendentesDosBoletins(lista, oms, bases.error ? [] : ((bases.data ?? []) as Base[]));
  const clientes = clientesDosPendentes(todas, juntos);
  const doCliente = todas.filter((l) => noRecorte(l, { ...f, regional: null, de: 0, ate: 0 }, juntos));
  const linhas = doCliente.filter((l) => noRecorte(l, f, juntos));
  const posicao = (r: string) => {
    const i = ordem.indexOf(r);
    return r === "" ? 1e6 : i < 0 ? 1e5 : i;
  };
  return {
    ok: true,
    linhas,
    resumo: resumoDosPendentes(linhas, ordem),
    clientes,
    regionais: [...new Set(doCliente.map((l) => l.regional))].sort(
      (a, b) => posicao(a) - posicao(b) || a.localeCompare(b),
    ),
    meses: [...new Set(doCliente.map((l) => l.mes).filter((m) => m > 0))].sort((a, b) => a - b),
    nomeDoCliente: clientes.find((c) => c.chave === f.cliente)?.nome ?? "",
  };
}
