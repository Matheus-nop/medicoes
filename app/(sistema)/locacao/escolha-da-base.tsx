"use client";

import { CAMPO } from "@/components/ui";
import { chaveDaFicha, type Vinculo } from "@/lib/medicoes/arquivo";
import { acharFicha, basesParecidas, fichaCompleta, semelhancaDeNomes } from "@/lib/medicoes/bases";
import { sugestaoDaBase } from "@/lib/medicoes/locacao";

/** O que o seletor precisa saber de cada base do cadastro. */
/** O grupo de um nome de cliente pelos vínculos: os nomes ligados são um cliente só. */
export const grupoPelosVinculos = (vinculos: Vinculo[]) => (c: string) => chaveDaFicha(c, vinculos);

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
 * A escolha com que o boletim chega: a ficha com esse nome (ou outro nome) no
 * grupo do cliente, a completa primeiro; senão, uma nova com o que o nome já
 * diz (o projeto e o bloco).
 */
export function escolhaInicial(
  bases: BaseParaEscolher[],
  cliente: string,
  nome: string,
  vinculos: Vinculo[] = [],
): EscolhaDaBase {
  const grupoDe = grupoPelosVinculos(vinculos);
  const achada = acharFicha(bases, cliente, nome, grupoDe);
  if (achada) return { tipo: "existente", id: achada.id };
  // Sem a do nome, a parecida completa do mesmo grupo já vem escolhida
  // ("CORTADOS - BONSUCESSO" na locação é a "CORTADOS - NORTE" da manutenção):
  // a pessoa confirma, ou troca. Só quando o nome bate em boa parte.
  const parecida = basesParecidas(bases, nome, cliente, 1, grupoDe)[0];
  if (
    parecida &&
    fichaCompleta(parecida) &&
    grupoDe(parecida.cliente) === grupoDe(cliente) &&
    Math.max(...[parecida.nome, ...(parecida.apelidos ?? [])].map((n) => semelhancaDeNomes(nome, n))) >= 0.6
  ) {
    return { tipo: "existente", id: parecida.id };
  }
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
  vinculos = [],
}: {
  nome: string;
  cliente: string;
  bases: BaseParaEscolher[];
  /** Os nomes de cliente ligados: as fichas do grupo vêm antes. */
  vinculos?: Vinculo[];
  valor: EscolhaDaBase;
  aoMudar: (e: EscolhaDaBase) => void;
  desligado?: boolean;
}) {
  const grupoDe = grupoPelosVinculos(vinculos);
  const parecidas = basesParecidas(bases, nome, cliente, 6, grupoDe);
  const ids = new Set(parecidas.map((b) => b.id));
  // As do grupo do cliente primeiro (as outras são de outro cliente, como a Rio+).
  const resto = bases
    .filter((b) => !ids.has(b.id))
    .sort((a, b) => Number(grupoDe(b.cliente) === grupoDe(cliente)) - Number(grupoDe(a.cliente) === grupoDe(cliente)) || a.nome.localeCompare(b.nome));
  const rotulo = (b: BaseParaEscolher) => {
    const falta = faltaAegea(b);
    return `${b.nome}${grupoDe(b.cliente) !== grupoDe(cliente) ? ` · ${b.cliente}` : ""}${falta.length ? " — sem os dados da AEGEA" : " ✓"}`;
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
