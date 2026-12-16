import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { Cabecalho, ESTILO_BOTAO } from "@/components/ui";
import { Imprimir } from "@/components/imprimir";
import { createClient } from "@/lib/supabase/server";
import { enderecoDoRecorte, periodoDoRecorte, recorteDoEndereco } from "@/lib/medicoes/pendentes";
import { carregarPendentes } from "../dados";
import { PapelDosPendentes } from "./papel";

export const dynamic = "force-dynamic";

type Busca = { cliente?: string; regional?: string; de?: string; ate?: string };

const carregar = cache((q: string) => carregarPendentes(recorteDoEndereco(Object.fromEntries(new URLSearchParams(q)))));

/** O título é o nome que o "Salvar como PDF" sugere. */
export async function generateMetadata({ searchParams }: { searchParams: Promise<Busca> }): Promise<Metadata> {
  const f = recorteDoEndereco(await searchParams);
  const carga = await carregar(enderecoDoRecorte(f));
  const partes = ["Manutenções pendentes de faturamento"];
  if (carga.ok && carga.nomeDoCliente) partes.push(carga.nomeDoCliente);
  if (f.regional) partes.push(f.regional);
  if (carga.ok) partes.push(periodoDoRecorte(f, carga.resumo.porMes.map((m) => m.mes)));
  return { title: partes.join(" - ").replace(/\//g, "-") };
}

/** O relatório dos pendentes em papel: A4 em pé, em PDF pelo próprio navegador. */
export default async function FolhaDosPendentes({ searchParams }: { searchParams: Promise<Busca> }) {
  const f = recorteDoEndereco(await searchParams);
  const endereco = enderecoDoRecorte(f);
  const carga = await carregar(endereco);
  if (!carga.ok) return <p className="p-8 text-center text-sm text-texto-2">{carga.erro}</p>;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: perfil } = auth.user
    ? await supabase.from("perfis").select("nome").eq("id", auth.user.id).maybeSingle()
    : { data: null };
  return (
    <div className="space-y-5">
      <Cabecalho
        titulo="Pendentes de faturamento em PDF"
        resumo="O papel da casa. O PDF sai do botão de imprimir — escolha “Salvar como PDF”."
        acoes={
          <>
            <Link href={`/pendentes${endereco}`} className={ESTILO_BOTAO.discreto}>
              Voltar aos pendentes
            </Link>
            <a href={`/pendentes/planilha${endereco}`} className={ESTILO_BOTAO.contorno} download>
              Planilha (.xlsx)
            </a>
            <Imprimir rotulo="Imprimir / PDF" margem="10mm" />
          </>
        }
      />
      <div className="overflow-x-auto pb-6">
        <PapelDosPendentes
          cliente={carga.nomeDoCliente}
          regional={f.regional}
          periodo={periodoDoRecorte(f, carga.resumo.porMes.map((m) => m.mes))}
          linhas={carga.linhas}
          resumo={carga.resumo}
          emitidoPor={perfil?.nome ?? ""}
        />
      </div>
    </div>
  );
}
