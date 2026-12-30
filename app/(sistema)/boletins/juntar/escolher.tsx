"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Aviso, CAMPO, Campo, ESTILO_BOTAO, Painel, Selo } from "@/components/ui";
import { emReais } from "@/lib/medicoes/dinheiro";
import { ordemDaReferencia, rotuloDaReferencia } from "@/lib/medicoes/arquivo";
import { ROTULO_SITUACAO, TOM_SITUACAO, documentoDoBoletim, type BoletimAtual } from "@/lib/medicoes/medicoes";
import { baseCombina, cabecalhoUnificado, porQueNaoUnifica } from "@/lib/medicoes/unificado";
import { dataCurta } from "../../formato";

/**
 * A lista para marcar: os boletins da busca, do mês mais novo ao mais antigo.
 * Começa com os fechados da base marcados — é o que ficou para mandar.
 */
export function Escolher({
  boletins,
  baseInicial,
  marcadosInicio,
  voltar,
}: {
  boletins: BoletimAtual[];
  baseInicial: string;
  marcadosInicio: number[];
  voltar: string;
}) {
  const [busca, setBusca] = useState(baseInicial);
  const [marcados, setMarcados] = useState<Set<number>>(
    () =>
      new Set(
        marcadosInicio.length
          ? marcadosInicio
          : boletins.filter((b) => b.situacao === "fechado" && baseCombina(b.base, baseInicial)).map((b) => b.id),
      ),
  );

  const vistos = useMemo(
    () =>
      boletins
        .filter((b) => baseCombina(b.base, busca) || marcados.has(b.id))
        .sort(
          (a, b) =>
            ordemDaReferencia(b.referencia) - ordemDaReferencia(a.referencia) ||
            (b.documento ?? "").localeCompare(a.documento ?? "", undefined, { numeric: true }),
        ),
    [boletins, busca, marcados],
  );
  const meses = [...new Set(vistos.map((b) => ordemDaReferencia(b.referencia)))];
  const escolhidos = boletins.filter((b) => marcados.has(b.id));
  const naoDa = porQueNaoUnifica(escolhidos);
  const total = escolhidos.reduce((t, b) => t + Number(b.valor), 0);
  const c = escolhidos.length ? cabecalhoUnificado(escolhidos) : null;
  const trocar = (id: number) =>
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Campo rotulo="Base" className="min-w-[18rem] flex-1">
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Palavras do nome da base, em qualquer ordem"
            className={`${CAMPO} w-full`}
          />
        </Campo>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {marcados.size > 0 && (
            <button type="button" onClick={() => setMarcados(new Set())} className={ESTILO_BOTAO.discreto}>
              Desmarcar todos
            </button>
          )}
          {naoDa ? (
            <span className={`${ESTILO_BOTAO.primario} pointer-events-none opacity-50`}>Abrir o papel unificado</span>
          ) : (
            <Link
              href={`/boletins/juntos?${new URLSearchParams({ ids: escolhidos.map((b) => b.id).join(","), voltar })}`}
              className={ESTILO_BOTAO.primario}
            >
              Abrir o papel unificado · {escolhidos.length} BMs · {emReais(total)}
            </Link>
          )}
        </div>
      </div>
      {escolhidos.length > 0 && naoDa && <Aviso tom="erro">{naoDa}</Aviso>}
      {c && !naoDa && (
        <p className="text-sm text-texto-2">
          No papel: Documentos Nº <strong className="text-texto">{c.documentos}</strong> ·{" "}
          <strong className="text-texto">{c.meses}</strong> · base {c.base}.
        </p>
      )}

      {meses.map((m) => {
        const doMes = vistos.filter((b) => ordemDaReferencia(b.referencia) === m);
        return (
          <Painel key={m} titulo={m ? rotuloDaReferencia(m) : "Sem mês de referência"} descricao={`${doMes.length} boletim(ns)`}>
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {doMes.map((b) => {
                const marcado = marcados.has(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 shadow-cartao ${
                      marcado ? "border-acento bg-acento-fraco" : "border-borda bg-superficie"
                    }`}
                  >
                    <input type="checkbox" checked={marcado} onChange={() => trocar(b.id)} className="mt-1 size-4 accent-acento" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="truncate text-sm font-semibold">{b.base || "base que o Sisloc não diz"}</span>
                        <Selo tom={TOM_SITUACAO[b.situacao]}>{ROTULO_SITUACAO[b.situacao]}</Selo>
                      </span>
                      <span className="block text-xs text-texto-3">
                        Nº {documentoDoBoletim({ ...b, referencia: null })} · {b.numero} · {b.oms} OM(s)
                        {b.fechado_em && ` · emitido em ${dataCurta(b.fechado_em)}`}
                      </span>
                      <span className="mt-1 block text-sm font-semibold tabular-nums">{emReais(Number(b.valor))}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </Painel>
        );
      })}
      {vistos.length === 0 && <Aviso tom="erro">Nenhum boletim com essas palavras no nome da base.</Aviso>}
    </div>
  );
}
