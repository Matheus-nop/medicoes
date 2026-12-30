"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Aviso, Botao, CAMPO } from "@/components/ui";
import { andar } from "../../acoes";

/**
 * Mandou o papel unificado? Os boletins fechados dele passam a enviados de uma
 * vez, com a mesma anotação — um andamento em cada, como se fosse um a um.
 */
export function MarcarEnviados({ ids, numeros }: { ids: number[]; numeros: string[] }) {
  const router = useRouter();
  const [nota, setNota] = useState("");
  const [recado, setRecado] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const [enviando, iniciar] = useTransition();

  function marcar() {
    setRecado(null);
    iniciar(async () => {
      const falhas: string[] = [];
      for (const [k, id] of ids.entries()) {
        const r = await andar(id, "enviado", nota.trim() || "papel unificado");
        if (!r.ok) falhas.push(`${numeros[k]}: ${r.erro ?? "não deu certo"}`);
      }
      setRecado(
        falhas.length
          ? { tom: "erro", texto: `Não marcou: ${falhas.join(" · ")}` }
          : { tom: "ok", texto: `${ids.length} boletim(ns) marcado(s) como enviado(s).` },
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-borda bg-superficie p-3 text-sm">
      <span className="text-texto-2">
        Mandou este papel? {numeros.join(", ")} {ids.length === 1 ? "está fechado" : "estão fechados"}:
      </span>
      <input
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder="para quem foi, por onde"
        aria-label="Anotação do envio"
        className={`${CAMPO} min-w-[16rem] flex-1`}
      />
      <Botao variante="primario" disabled={enviando} onClick={marcar}>
        {enviando ? "Marcando…" : `Marcar ${ids.length === 1 ? "como enviado" : `os ${ids.length} como enviados`}`}
      </Botao>
      {recado && (
        <div className="basis-full">
          <Aviso tom={recado.tom} aoFechar={() => setRecado(null)}>
            {recado.texto}
          </Aviso>
        </div>
      )}
    </div>
  );
}
