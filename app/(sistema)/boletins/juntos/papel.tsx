import Image from "next/image";
import { emReais } from "@/lib/medicoes/dinheiro";
import { FORNECEDOR, documentoDoBoletim, type BoletimAtual, type ItemDoBoletim } from "@/lib/medicoes/medicoes";
import { cabecalhoUnificado, emOrdem } from "@/lib/medicoes/unificado";
import { dataCurta } from "../../formato";
import {
  CABECALHO,
  COLUNAS,
  Dado,
  LinhaDaOm,
  Rotulo,
  SUBTITULO,
  type Variante,
} from "../[id]/folha/papel-2026";

/**
 * O papel unificado: vários boletins do mesmo cliente num papel só, no mesmo
 * desenho do padrão 2026. O que diz que são vários:
 *
 * - o selo "MEDIÇÃO UNIFICADA · 3 BOLETINS" junto do título;
 * - as caixas do topo com os Documentos Nº e os meses de todos;
 * - o quadro "Boletins desta medição", um por linha, com emissão, itens e valor;
 * - na tabela, cada boletim com a sua faixa e o seu subtotal, e no fim o total.
 *
 * Os itens se numeram em sequência no papel inteiro. Cada boletim continua com
 * o seu número e o seu andamento no sistema: nada aqui se grava.
 */
export function PapelUnificado({
  partes,
  emitidoEm,
}: {
  partes: { boletim: BoletimAtual; itens: ItemDoBoletim[] }[];
  /** A data deste papel — o dia em que se juntou para mandar. */
  emitidoEm: string;
}) {
  const ordem = emOrdem(partes.map((p) => p.boletim));
  const lista = ordem.map((b) => partes.find((p) => p.boletim.id === b.id)!);
  const c = cabecalhoUnificado(ordem);
  const variante: Variante = c.modelo === "aguas" || c.modelo === "acao" ? "aguas" : "rio_mais";
  const colunas = COLUNAS[variante];
  const soma = colunas.reduce((t, x) => t + x, 0);
  const largura = (x: number) => `${((x / soma) * 100).toFixed(2)}%`;
  const comStatus = variante === "rio_mais";
  // Onde fica o valor: depois de item, descrição, patrimônio, data, (Nº OM) e proposta.
  const antesDoValor = comStatus ? 5 : 6;
  const depoisDoValor = colunas.length - antesDoValor - 1;
  const todos = lista.flatMap((p) => p.itens);
  const total = todos.reduce((t, i) => t + i.valor, 0);
  const faturados = todos.filter((i) => i.faturada).length;
  const contatoCliente = [c.contato, c.email].filter(Boolean).join(" — ");
  const doc = (b: BoletimAtual) => documentoDoBoletim({ ...b, referencia: null });
  const mes = (b: BoletimAtual) => (b.referencia ?? "").replace(/\s*\/\s*/, " / ");

  const caixas: [string, string][] = [
    ["DOCUMENTOS Nº", c.documentos],
    ["MESES DE REFERÊNCIA", c.meses],
    ["DATA DE EMISSÃO", emitidoEm],
    ["BASE / FISCALIZAÇÃO", c.base],
  ];

  let n = 0;
  return (
    <div
      id="folha"
      className="mx-auto w-[277mm] min-w-[277mm] bg-white px-[4mm] pt-[3mm] pb-[2mm] font-sans text-[#2B2B2B] [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:w-[325mm] print:min-w-0 print:[zoom:0.84]"
    >
      {/* ── Topo: a marca, o título e o selo da unificação ─ */}
      <div className="flex items-center justify-between pb-[2mm]">
        <Image
          src="/medicoes/logo-acao.png"
          alt="Ação Vendas e Serviços"
          width={263}
          height={120}
          priority
          className="h-[13mm] w-auto"
        />
        <div className="text-right">
          <p className="text-[21pt] leading-tight font-bold text-[#1F2647]">BOLETIM DE MEDIÇÃO</p>
          <p className="flex items-center justify-end gap-[2mm] text-[10pt] font-bold text-[#8A8A93]">
            <span className="bg-[#1F2647] px-[2mm] py-[0.3mm] text-[8pt] tracking-wide text-white">
              MEDIÇÃO UNIFICADA · {lista.length} BOLETINS
            </span>
            {SUBTITULO[variante]}
          </p>
        </div>
      </div>

      {/* ── As quatro caixas ─────────────────────────────── */}
      <div className="grid grid-cols-4 gap-[2mm]">
        {caixas.map(([rotulo, valor]) => (
          <div key={rotulo} className="border border-[#D8DBE4] bg-[#F3F5F8] px-[2mm] py-[1.2mm]">
            <Rotulo>{rotulo}</Rotulo>
            <p className="min-h-[13pt] text-[11pt] leading-tight font-bold text-[#16203E]">{valor || " "}</p>
          </div>
        ))}
      </div>

      {/* ── Fornecedor, cliente e os boletins desta medição ─ */}
      <p className="mt-[3mm] text-[8pt] font-bold text-[#1F2647]">DADOS DO FORNECEDOR, DO CLIENTE E DOS BOLETINS</p>
      <div className="grid grid-cols-[1fr_1fr_1.05fr] gap-x-[4%]">
        <div>
          <Dado rotulo="Fornecedor" valor={FORNECEDOR.nome} />
          <Dado rotulo="Contato / e-mail" valor={FORNECEDOR.contato} />
          <Dado rotulo="Telefone" valor={FORNECEDOR.telefone} />
          <Dado rotulo="Base / fiscalização" valor={c.base} />
        </div>
        <div>
          <Dado rotulo="Cliente" valor={c.cliente} />
          <Dado rotulo="Contato / e-mail" valor={contatoCliente} />
          <Dado rotulo="Telefone" valor={c.telefone} />
          <Dado rotulo="Local da obra" valor={c.local_obra} />
        </div>
        <div>
          <p className="pt-0.5 text-[6.5pt] leading-tight font-bold tracking-wide text-[#8A8A93] uppercase">
            Boletins desta medição
          </p>
          <table className="mt-[1mm] w-full table-fixed border-collapse text-[7.5pt]">
            <colgroup>
              <col style={{ width: "13%" }} />
              <col style={{ width: "29%" }} />
              <col style={{ width: "20%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "27%" }} />
            </colgroup>
            <thead>
              <tr className="bg-[#F3F5F8] text-[7pt] font-bold text-[#8A8A93] uppercase">
                <th className="border border-[#D8DBE4] py-[0.8mm]">Nº</th>
                <th className="border border-[#D8DBE4]">Mês</th>
                <th className="border border-[#D8DBE4]">Emissão</th>
                <th className="border border-[#D8DBE4]">Itens</th>
                <th className="border border-[#D8DBE4]">Valor (R$)</th>
              </tr>
            </thead>
            <tbody>
              {lista.map(({ boletim: b, itens }) => (
                <tr key={b.id} className="h-[4.5mm] text-center">
                  <td className="border border-[#D8DBE4] font-bold">{doc(b)}</td>
                  <td className="border border-[#D8DBE4]">{mes(b)}</td>
                  <td className="border border-[#D8DBE4]">{b.fechado_em ? dataCurta(b.fechado_em) : ""}</td>
                  <td className="border border-[#D8DBE4]">{itens.length}</td>
                  <td className="border border-[#D8DBE4] tabular-nums">{emReais(itens.reduce((t, i) => t + i.valor, 0))}</td>
                </tr>
              ))}
              <tr className="h-[5.5mm] bg-[#F3F5F8] text-center font-bold text-[#16203E]">
                <td colSpan={3} className="border border-[#D8DBE4] pl-2 text-left">
                  Unificado
                </td>
                <td className="border border-[#D8DBE4]">{todos.length}</td>
                <td className="border border-[#D8DBE4] tabular-nums">{emReais(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ── As OMs, boletim a boletim ────────────────────── */}
      <table className="mt-[3mm] w-full table-fixed border-collapse text-[8pt]">
        <colgroup>
          {colunas.map((x, k) => (
            <col key={k} style={{ width: largura(x) }} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-[#1F2647] text-white">
            {CABECALHO[variante].map((t) => (
              <th key={t} className="px-1 py-[1.8mm] text-center text-[7.5pt] leading-tight font-bold whitespace-pre-line">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lista.map(({ boletim: b, itens }) => {
            const subtotal = itens.reduce((t, i) => t + i.valor, 0);
            return [
              <tr key={`f${b.id}`} className="h-[5.5mm] break-after-avoid bg-[#E4E8F1] text-[8pt] font-bold text-[#16203E]">
                <td colSpan={colunas.length} className="border border-[#D8DBE4] px-2">
                  BOLETIM Nº {doc(b)} · {mes(b)}
                  {b.fechado_em && <span className="font-normal text-[#5A6072]"> · emitido em {dataCurta(b.fechado_em)}</span>}
                </td>
              </tr>,
              ...itens.map((i) => <LinhaDaOm key={i.id} item={i} n={n++} comStatus={comStatus} />),
              <tr key={`s${b.id}`} className="h-[5mm] break-inside-avoid text-[8pt] font-bold">
                <td colSpan={antesDoValor} className="border border-[#D8DBE4] pr-2 text-right text-[#5A6072]">
                  Subtotal do boletim Nº {doc(b)}
                </td>
                <td className="border border-[#D8DBE4] px-1 text-center tabular-nums">{emReais(subtotal)}</td>
                <td colSpan={depoisDoValor} className="border border-[#D8DBE4]" />
              </tr>,
            ];
          })}
          <tr className="h-[7mm] break-inside-avoid bg-[#16203E] text-[10.5pt] font-bold text-white">
            <td colSpan={antesDoValor} className="pl-2 text-left">
              TOTAL DA MEDIÇÃO UNIFICADA
            </td>
            <td className="px-1 text-center tabular-nums whitespace-nowrap">{emReais(total)}</td>
            <td colSpan={depoisDoValor} />
          </tr>
        </tbody>
      </table>

      <p className="mt-[2mm] flex gap-[14mm] py-[1mm] text-[8.5pt]">
        <span>
          <span className="font-bold text-[#8A8A93]">Boletins:</span> <span className="ml-2">{lista.length}</span>
        </span>
        <span>
          <span className="font-bold text-[#8A8A93]">Itens lançados:</span> <span className="ml-2">{todos.length}</span>
        </span>
        {comStatus && (
          <>
            <span>
              <span className="font-bold text-[#8A8A93]">Pendentes:</span>{" "}
              <span className="ml-2">{todos.length - faturados}</span>
            </span>
            <span>
              <span className="font-bold text-[#8A8A93]">Faturados:</span> <span className="ml-2">{faturados}</span>
            </span>
          </>
        )}
      </p>

      <div className="mt-[2mm] break-inside-avoid">
        <p className="text-[8pt] font-bold text-[#1F2647]">OBSERVAÇÕES GERAIS</p>
        <p className="mt-0.5 min-h-[9mm] border border-[#D8DBE4] bg-[#F3F5F8] p-[1.5mm] text-[8.5pt] whitespace-pre-line">
          {[
            `Medição unificada dos boletins ${lista.map(({ boletim: b }) => `Nº ${doc(b)} (${mes(b)})`).join(", ").replace(/, ([^,]*)$/, " e $1")}. Cada boletim mantém o seu número e os seus itens; o total acima é a soma deles.`,
            ...lista
              .filter(({ boletim: b }) => b.observacao?.trim())
              .map(({ boletim: b }) => `Nº ${doc(b)}: ${b.observacao!.trim()}`),
          ].join("\n")}
        </p>
      </div>
    </div>
  );
}
