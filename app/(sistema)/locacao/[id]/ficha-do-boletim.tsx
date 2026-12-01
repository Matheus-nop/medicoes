"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Botao } from "@/components/ui";
import type { Vinculo } from "@/lib/medicoes/arquivo";
import { fichaCompleta } from "@/lib/medicoes/bases";
import { emReais } from "@/lib/medicoes/dinheiro";
import { trocarFichaDoBoletim } from "../acoes";
import { escolhaInicial, SeletorDaBase, type BaseParaEscolher, type EscolhaDaBase } from "../escolha-da-base";

/**
 * A ficha do cadastro de um boletim do Sisloc já importado, e a manutenção
 * que casa com ele (os BMs da mesma ficha). Quando ligou na ficha errada, ou
 * numa vazia, "Trocar ficha" abre o seletor ali mesmo: escolher uma
 * existente guarda o nome do Sisloc nos outros nomes dela, e da próxima
 * importação o boletim já chega com ela.
 */
export function FichaDoBoletim({
  medicaoId,
  boletimId,
  baseNome,
  cliente,
  ficha,
  bases,
  vinculos,
  manutencao,
  podeMexer,
}: {
  medicaoId: number;
  boletimId: number;
  baseNome: string;
  cliente: string;
  ficha: (BaseParaEscolher & { cliente: string }) | null;
  bases: BaseParaEscolher[];
  vinculos: Vinculo[];
  /** Os BMs de manutenção que caíram na mesma ficha. */
  manutencao: { documento: string; valor: number }[];
  podeMexer: boolean;
}) {
  const router = useRouter();
  const completa = fichaCompleta(ficha);
  const [trocando, setTrocando] = useState(!completa && podeMexer);
  const [escolha, setEscolha] = useState<EscolhaDaBase>(
    ficha ? { tipo: "existente", id: ficha.id } : escolhaInicial(bases, cliente, baseNome, vinculos),
  );
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  return (
    <div className="space-y-2 border-b border-borda bg-superficie-2 px-4 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={completa ? "text-texto-2" : "text-manutencao"}>
          Ficha: {ficha ? `${ficha.nome} · ${ficha.cliente}` : "nenhuma"}
          {ficha && !completa ? " — sem os dados da AEGEA" : ""}
        </span>
        <span className={manutencao.length ? "text-disponivel" : "text-texto-3"}>
          {manutencao.length
            ? `Manutenção que casa: ${manutencao.map((x) => `${x.documento} (${emReais(x.valor)})`).join(", ")}`
            : "Nenhum BM de manutenção casa com esta base"}
        </span>
        {podeMexer && !trocando && (
          <button type="button" onClick={() => setTrocando(true)} className="ml-auto font-semibold text-acento underline">
            Trocar ficha
          </button>
        )}
      </div>
      {erro && (
        <Aviso tom="erro" aoFechar={() => setErro(null)}>
          {erro}
        </Aviso>
      )}
      {trocando && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,28rem)_auto] sm:items-start">
          <SeletorDaBase
            nome={baseNome}
            cliente={cliente}
            bases={bases}
            vinculos={vinculos}
            valor={escolha}
            aoMudar={setEscolha}
            desligado={ocupado}
          />
          <div className="flex items-center gap-3">
            <Botao
              variante="primario"
              disabled={ocupado}
              onClick={() =>
                iniciar(async () => {
                  setErro(null);
                  const r = await trocarFichaDoBoletim(medicaoId, boletimId, escolha);
                  if (!r.ok) return setErro(r.erro ?? "Não deu certo.");
                  setTrocando(false);
                  router.refresh();
                })
              }
            >
              {escolha.tipo === "nova" ? "Cadastrar e ligar" : "Ligar a esta ficha"}
            </Botao>
            {completa && (
              <button type="button" onClick={() => setTrocando(false)} className="font-semibold text-texto-3 underline">
                Cancelar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
