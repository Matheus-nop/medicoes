import type { Metadata } from "next";
import Link from "next/link";
import { Aviso, Cabecalho, ESTILO_BOTAO } from "@/components/ui";
import { Imprimir } from "@/components/imprimir";
import { createClient } from "@/lib/supabase/server";
import { sessaoAtual } from "@/lib/supabase/papel";
import { podeLancar } from "@/lib/medicoes/papeis";
import { emReais } from "@/lib/medicoes/dinheiro";
import { situacaoLida, type BoletimAtual, type FonteDoValor, type ItemDoBoletim } from "@/lib/medicoes/medicoes";
import { arquivoUnificado, cabecalhoUnificado, porQueNaoUnifica } from "@/lib/medicoes/unificado";
import { ordenarPelaData } from "../[id]/dados";
import { dataCurta } from "../../formato";
import { PapelUnificado } from "./papel";
import { MarcarEnviados } from "./enviar";

export const dynamic = "force-dynamic";

type Busca = { ids?: string; voltar?: string };

const idsDe = (q: Busca) => [...new Set((q.ids ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))];

async function lerBoletins(ids: number[]) {
  const supabase = await createClient();
  const { data, error } = ids.length
    ? await supabase.from("boletins_atual").select("*").in("id", ids)
    : { data: [], error: null };
  const boletins = ((data ?? []) as BoletimAtual[]).map((b) => ({
    ...b,
    situacao: situacaoLida(b.situacao),
    valor: Number(b.valor),
  }));
  return { supabase, boletins, erro: error?.message ?? null };
}

/** O título é o nome que o navegador sugere ao "Salvar como PDF". */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Busca> }): Promise<Metadata> {
  const { boletins } = await lerBoletins(idsDe(await searchParams));
  return boletins.length ? { title: arquivoUnificado(boletins) } : {};
}

/**
 * O papel unificado (`/boletins/juntos?ids=168,179,190`): os boletins
 * escolhidos em `/boletins/juntar`, num papel só, para mandar ao cliente de uma
 * vez. Nada se grava — cada boletim continua com o seu número e o seu
 * andamento —, e "Marcar como enviados" anda os fechados juntos.
 */
export default async function BoletinsJuntos({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ids = idsDe(q);
  const [{ supabase, boletins, erro }, sessao] = await Promise.all([lerBoletins(ids), sessaoAtual()]);
  const voltar = q.voltar?.startsWith("/") ? q.voltar : "/";
  const naoDa = erro ?? (boletins.length < ids.length ? "Algum dos boletins não foi encontrado." : porQueNaoUnifica(boletins));

  const { data: oms } = boletins.length
    ? await supabase.from("boletim_oms_atual").select("*").in("boletim_id", boletins.map((b) => b.id))
    : { data: [] };
  const porBoletim = new Map<number, ItemDoBoletim[]>();
  for (const i of (oms ?? []) as (ItemDoBoletim & { boletim_id: number; fonte: string })[]) {
    const item = { ...i, valor: Number(i.valor), custo: i.custo === null ? null : Number(i.custo), fonte: i.fonte as FonteDoValor };
    porBoletim.set(i.boletim_id, [...(porBoletim.get(i.boletim_id) ?? []), item]);
  }
  const partes = boletins.map((b) => ({ boletim: b, itens: ordenarPelaData(porBoletim.get(b.id) ?? []) }));
  const total = boletins.reduce((t, b) => t + b.valor, 0);
  const c = cabecalhoUnificado(boletins);
  const fechados = boletins.filter((b) => b.situacao === "fechado");

  return (
    <div className="space-y-4">
      <div className="space-y-3 print:hidden">
        <Cabecalho
          titulo={`Papel unificado · ${c.base || c.cliente}`}
          resumo={
            <>
              Boletins Nº {c.documentos} · {c.meses} · {emReais(total)}. Um papel só, em A4 deitado: para o PDF,
              escolha &quot;Salvar como PDF&quot; na janela de impressão. Cada boletim continua com o seu número e o
              seu andamento.
            </>
          }
          acoes={
            <>
              <Link href={voltar} className={ESTILO_BOTAO.discreto}>
                Voltar
              </Link>
              <Link
                href={`/boletins/juntar?${new URLSearchParams({ cliente: c.cliente, base: c.base, ids: ids.join(",") })}`}
                className={ESTILO_BOTAO.contorno}
              >
                Trocar os boletins
              </Link>
              {!naoDa && <Imprimir rotulo="Imprimir / PDF" orientacao="landscape" />}
            </>
          }
        />
        {!naoDa && fechados.length > 0 && podeLancar(sessao.papel, "boletim") && (
          <MarcarEnviados ids={fechados.map((b) => b.id)} numeros={fechados.map((b) => b.numero)} />
        )}
      </div>

      {naoDa ? (
        <Aviso tom="erro">{naoDa}</Aviso>
      ) : (
        <div className="overflow-x-auto print:overflow-visible">
          <PapelUnificado partes={partes} emitidoEm={dataCurta(new Date().toISOString())} />
        </div>
      )}
    </div>
  );
}
