"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CAMPO, Campo } from "@/components/ui";
import { rotuloDaReferencia } from "@/lib/medicoes/arquivo";
import { emReais } from "@/lib/medicoes/dinheiro";

/**
 * O recorte dos pendentes: cliente, regional e período. Cada escolha vai para
 * o endereço — é ele que o PDF e a planilha leem, e é ele que se manda a quem
 * precisa ver o mesmo recorte.
 */
export function FiltrosDosPendentes({
  clientes,
  regionais,
  meses,
  cliente,
  regional,
  de,
  ate,
}: {
  clientes: { chave: string; nome: string; valor: number }[];
  regionais: string[];
  meses: number[];
  cliente: string;
  regional: string | null;
  de: number;
  ate: number;
}) {
  const router = useRouter();
  const caminho = usePathname();
  const busca = useSearchParams();

  function levar(mudancas: Record<string, string | null>) {
    const p = new URLSearchParams(busca.toString());
    for (const [k, v] of Object.entries(mudancas)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    const s = p.toString();
    router.push(s ? `${caminho}?${s}` : caminho);
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Campo rotulo="Cliente" className="w-full sm:w-80">
        <select
          value={cliente}
          // Trocar de cliente zera a regional e o período: os do outro não valem aqui.
          onChange={(e) => levar({ cliente: e.target.value || null, regional: null, de: null, ate: null })}
          className={`${CAMPO} w-full`}
        >
          <option value="">Todos os clientes</option>
          {clientes.map((c) => (
            <option key={c.chave} value={c.chave}>
              {c.nome} · {emReais(c.valor)}
            </option>
          ))}
        </select>
      </Campo>
      <Campo rotulo="Regional">
        <select
          value={regional === null ? "*" : regional}
          onChange={(e) => levar({ regional: e.target.value === "*" ? null : e.target.value })}
          className={CAMPO}
        >
          <option value="*">Todas</option>
          {regionais.map((r) => (
            <option key={r || "sem"} value={r}>
              {r || "Sem regional"}
            </option>
          ))}
        </select>
      </Campo>
      <Campo rotulo="De">
        <select value={de || ""} onChange={(e) => levar({ de: e.target.value || null })} className={CAMPO}>
          <option value="">Desde o início</option>
          {meses.map((m) => (
            <option key={m} value={m}>
              {rotuloDaReferencia(m)}
            </option>
          ))}
        </select>
      </Campo>
      <Campo rotulo="Até">
        <select value={ate || ""} onChange={(e) => levar({ ate: e.target.value || null })} className={CAMPO}>
          <option value="">Até hoje</option>
          {meses.map((m) => (
            <option key={m} value={m}>
              {rotuloDaReferencia(m)}
            </option>
          ))}
        </select>
      </Campo>
    </div>
  );
}
