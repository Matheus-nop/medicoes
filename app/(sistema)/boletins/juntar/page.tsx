import Link from "next/link";
import { Cabecalho, ESTILO_BOTAO, Vazio } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { chaveDoCliente, situacaoLida, type BoletimAtual } from "@/lib/medicoes/medicoes";
import { Escolher } from "./escolher";

export const dynamic = "force-dynamic";

/**
 * Juntar boletins num papel só (`/boletins/juntar?cliente=&base=`): os
 * apresentados do cliente, com a busca pela base já preenchida e marcados os
 * fechados que ainda não foram ao cliente. Daqui sai o papel unificado.
 */
export default async function JuntarBoletins({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; base?: string; ids?: string }>;
}) {
  const q = await searchParams;
  const cliente = (q.cliente ?? "").trim();
  const supabase = await createClient();
  const { data, error } = await supabase.from("boletins_atual").select("*");
  if (error) {
    return (
      <div className="rounded-lg border border-borda bg-superficie p-8 text-center">
        <p className="font-medium">Não foi possível carregar os boletins</p>
        <p className="mt-1 text-sm text-texto-2">{error.message}</p>
      </div>
    );
  }
  const doCliente = ((data ?? []) as BoletimAtual[])
    .map((b) => ({ ...b, situacao: situacaoLida(b.situacao), valor: Number(b.valor) }))
    .filter((b) => b.situacao !== "aberto" && (!cliente || chaveDoCliente(b.cliente) === chaveDoCliente(cliente)));
  const voltar = cliente && q.base ? `/boletins/base?${new URLSearchParams({ cliente, base: q.base })}` : "/";
  const marcados = (q.ids ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);

  return (
    <div className="space-y-5">
      <Cabecalho
        titulo="Unificar boletins"
        resumo={`${cliente || "Todos os clientes"} · escolha os boletins que vão juntos num papel só para o cliente. Nada se grava: cada boletim continua com o seu número e o seu andamento.`}
        acoes={
          <Link href={voltar} className={ESTILO_BOTAO.discreto}>
            Voltar
          </Link>
        }
      />
      {doCliente.length === 0 ? (
        <Vazio>Nenhum boletim fechado, enviado ou faturado deste cliente.</Vazio>
      ) : (
        <Escolher boletins={doCliente} baseInicial={q.base ?? ""} marcadosInicio={marcados} voltar={voltar} />
      )}
    </div>
  );
}
