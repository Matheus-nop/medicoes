import { createClient } from "@/lib/supabase/server";
import { periodoDoRecorte, recorteDoEndereco } from "@/lib/medicoes/pendentes";
import { carregarPendentes } from "../dados";
import { montarPlanilha } from "./planilha";

export const dynamic = "force-dynamic";

/** A planilha dos pendentes do recorte (`?cliente=&regional=&de=&ate=`), para baixar. */
export async function GET(req: Request) {
  const f = recorteDoEndereco(Object.fromEntries(new URL(req.url).searchParams));
  const carga = await carregarPendentes(f);
  if (!carga.ok) return new Response(carga.erro, { status: 500 });
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: perfil } = auth.user
    ? await supabase.from("perfis").select("nome").eq("id", auth.user.id).maybeSingle()
    : { data: null };
  const { buffer, nome } = await montarPlanilha({
    cliente: carga.nomeDoCliente,
    regional: f.regional,
    periodo: periodoDoRecorte(f, carga.resumo.porMes.map((m) => m.mes)),
    linhas: carga.linhas,
    resumo: carga.resumo,
    emitidoPor: perfil?.nome ?? "",
  });
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="pendentes.xlsx"; filename*=UTF-8''${encodeURIComponent(nome)}.xlsx`,
    },
  });
}
