"use client";

import { CAMPO } from "@/components/ui";
import { acharBaseEmQualquerCliente, basesParecidas } from "@/lib/medicoes/bases";
import { sugestaoDaBase } from "@/lib/medicoes/locacao";

/** O que o seletor precisa saber de cada base do cadastro. */
export interface BaseParaEscolher {
  id: number;
  cliente: string;
  nome: string;
  apelidos?: string[] | null;
  projeto?: string | null;
  municipio?: string | null;
  superintendencia?: string | null;
  bloco?: string | null;
  coordenador?: string | null;
}

/** A base de um boletim lido: uma do cadastro, ou uma nova com os dados da AEGEA. */
export type EscolhaDaBase =
  | { tipo: "existente"; id: number }
  | { tipo: "nova"; projeto: string; municipio: string; superintendencia: string; bloco: string; coordenador: string };

/**
 * A escolha com que o boletim chega: a base do cadastro com esse nome (ou
 * outro nome), mesmo de outro cliente quando só há uma; senão, uma nova com o
 * que o nome já diz.
 */
export function escolhaInicial(bases: BaseParaEscolher[], cliente: string, nome: string): EscolhaDaBase {
  const achada = acharBaseEmQualquerCliente(bases, cliente, nome);
  if (achada) return { tipo: "existente", id: achada.id };
  const s = sugestaoDaBase(nome);
  return {
    tipo: "nova",
    projeto: s.projeto ?? "",
    municipio: s.municipio ?? "",
    superintendencia: s.superintendencia ?? "",
    bloco: s.bloco ?? "",
    coordenador: "",
  };
}

const faltaAegea = (b: BaseParaEscolher) =>
  [!b.municipio && "município", !b.superintendencia && "superintendência", !b.bloco && "bloco"].filter(Boolean) as string[];

/**
 * O seletor da base de um boletim que não achou a sua no cadastro (ou achou
 * uma incompleta): as parecidas primeiro, depois todas, e "cadastrar nova" com
 * município, superintendência, bloco e coordenador ali mesmo. Associar a uma
 * existente guarda o nome do Sisloc nos outros nomes dela, e da próxima vez
 * o boletim já chega com ela.
 */
export function SeletorDaBase({
  nome,
  cliente,
  bases,
  valor,
  aoMudar,
  desligado,
}: {
  nome: string;
  cliente: string;
  bases: BaseParaEscolher[];
  valor: EscolhaDaBase;
  aoMudar: (e: EscolhaDaBase) => void;
  desligado?: boolean;
}) {
  const parecidas = basesParecidas(bases, nome, cliente);
  const ids = new Set(parecidas.map((b) => b.id));
  const resto = bases.filter((b) => !ids.has(b.id)).sort((a, b) => a.nome.localeCompare(b.nome));
  const rotulo = (b: BaseParaEscolher) => {
    const falta = faltaAegea(b);
    return `${b.nome}${b.cliente.trim().toUpperCase() !== cliente.trim().toUpperCase() ? ` · ${b.cliente}` : ""}${falta.length ? " — sem os dados da AEGEA" : ""}`;
  };
  const escolhida = valor.tipo === "existente" ? bases.find((b) => b.id === valor.id) : undefined;
  const falta = escolhida ? faltaAegea(escolhida) : [];
  const nova = valor.tipo === "nova" ? valor : null;
  const campo = (k: Exclude<keyof Extract<EscolhaDaBase, { tipo: "nova" }>, "tipo">, rotuloDoCampo: string) => (
    <label className="block">
      <span className="text-[11px] text-texto-3">{rotuloDoCampo}</span>
      <input
        value={nova?.[k] ?? ""}
        disabled={desligado}
        onChange={(e) => nova && aoMudar({ ...nova, [k]: k === "coordenador" ? e.target.value : e.target.value.toUpperCase() })}
        className={`${CAMPO} w-full py-1 text-xs`}
      />
    </label>
  );

  return (
    <div className="space-y-2">
      <select
        value={valor.tipo === "existente" ? String(valor.id) : "nova"}
        disabled={desligado}
        onChange={(e) => {
          if (e.target.value === "nova") {
            const s = escolhaInicial([], cliente, nome);
            aoMudar(s);
          } else aoMudar({ tipo: "existente", id: Number(e.target.value) });
        }}
        className={`${CAMPO} w-full text-xs`}
        aria-label={`Base do cadastro para ${nome}`}
      >
        <option value="nova">+ Cadastrar nova base: {nome}</option>
        {parecidas.length > 0 && (
          <optgroup label="Parecidas no cadastro">
            {parecidas.map((b) => (
              <option key={b.id} value={b.id}>
                {rotulo(b)}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="Todas as bases">
          {resto.map((b) => (
            <option key={b.id} value={b.id}>
              {rotulo(b)}
            </option>
          ))}
        </optgroup>
      </select>
      {escolhida && falta.length > 0 && (
        <p className="text-[11px] text-manutencao">
          Esta base está sem {falta.join(", ")} no cadastro: complete em Bases, ou escolha outra.
        </p>
      )}
      {nova && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-borda bg-superficie-2 p-2">
          {campo("projeto", "Projeto")}
          {campo("municipio", "Município")}
          {campo("superintendencia", "Superintendência")}
          {campo("bloco", "Bloco")}
          <div className="col-span-2">{campo("coordenador", "Coordenador (AEGEA)")}</div>
        </div>
      )}
    </div>
  );
}
