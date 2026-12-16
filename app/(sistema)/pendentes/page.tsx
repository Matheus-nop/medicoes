import type { Metadata } from "next";
import { recorteDoEndereco } from "@/lib/medicoes/pendentes";
import { carregarPendentes } from "./dados";
import { TelaDosPendentes } from "./tela";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Pendentes de faturamento" };

type Busca = { cliente?: string; regional?: string; de?: string; ate?: string };

/**
 * O que já foi medido e ainda não virou nota: as OMs de BM fechado ou enviado
 * que não foram faturadas. Não se digita nada aqui — a tela lê a situação dos
 * boletins, e o PDF e a planilha saem do mesmo recorte.
 */
export default async function Pendentes({ searchParams }: { searchParams: Promise<Busca> }) {
  const f = recorteDoEndereco(await searchParams);
  return <TelaDosPendentes f={f} carga={await carregarPendentes(f)} />;
}
