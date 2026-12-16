import { rotuloDaReferencia } from "@/lib/medicoes/arquivo";
import { emReais } from "@/lib/medicoes/dinheiro";
import {
  ROTULO_PENDENTE,
  boletinsDosPendentes,
  type OmPendente,
  type ResumoDosPendentes,
} from "@/lib/medicoes/pendentes";
import { dataCurta } from "../../formato";

/**
 * O relatório das manutenções pendentes de faturamento no papel da casa — o
 * mesmo desenho da medição de locação: a faixa azul com a logomarca, os
 * números, o resumo e o detalhe mês a mês, base a base, OM a OM.
 *
 * Vai para o cliente: leva o que se cobra e nada de custo. As cores são do
 * papel, não os tokens do sistema — sai igual no tema claro e no escuro.
 */

const AZUL = "#253F93";

function Numero({ rotulo, valor, detalhe, forte }: { rotulo: string; valor: string; detalhe?: string; forte?: boolean }) {
  return (
    <div className={`rounded-[2.5mm] px-[4mm] py-[2.5mm] ${forte ? "bg-[#EEF2FB]" : "border border-[#DCE1EC]"}`}>
      <p className={`text-[6.5pt] font-semibold tracking-[0.08em] uppercase ${forte ? "text-[#253F93]" : "text-[#7A8294]"}`}>{rotulo}</p>
      <p className={`text-[13pt] leading-tight font-bold tabular-nums ${forte ? "text-[#253F93]" : ""}`}>{valor}</p>
      {detalhe && <p className="text-[7pt] text-[#4A5368]">{detalhe}</p>}
    </div>
  );
}

function Titulo({ numero, children }: { numero: string; children: React.ReactNode }) {
  return (
    <div className="mt-[5mm] mb-[2mm] flex items-center gap-[2.5mm] break-after-avoid">
      <span className="grid size-[5.5mm] place-items-center rounded-full bg-[#253F93] text-[7pt] font-bold text-white">{numero}</span>
      <h2 className="text-[9.5pt] font-bold tracking-tight text-[#253F93]">{children}</h2>
      <span className="h-px flex-1 bg-[#DCE1EC]" />
    </div>
  );
}

const pct = (v: number, t: number) => (t > 0 ? `${((v / t) * 100).toFixed(1).replace(".", ",")}%` : "—");

export function PapelDosPendentes({
  cliente,
  regional,
  periodo,
  linhas,
  resumo: r,
  emitidoPor,
}: {
  cliente: string;
  regional: string | null;
  periodo: string;
  linhas: OmPendente[];
  resumo: ResumoDosPendentes;
  emitidoPor: string;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const meses = boletinsDosPendentes(linhas);
  const fechado = r.porSituacao.find((s) => s.situacao === "fechado");
  const enviado = r.porSituacao.find((s) => s.situacao === "enviado");

  const th = "px-[1.5mm] py-[1.3mm] text-left text-[6.5pt] font-semibold tracking-[0.06em] uppercase";
  const td = "px-[1.5mm] py-[0.9mm] border-b border-[#E9ECF2]";
  const num = "text-right tabular-nums whitespace-nowrap";

  return (
    <div
      id="folha"
      className="mx-auto w-[190mm] min-w-[190mm] bg-white font-sans text-[8pt] text-[#141B2D] shadow-xl [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:shadow-none"
    >
      <header className="rounded-b-[3mm] px-[8mm] pt-[6mm] pb-[5mm] text-white" style={{ background: AZUL }}>
        <div className="flex items-start justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element -- o papel imprime a arte como está */}
          <img src="/logo-branco.svg" alt="Grupo Nova Opção" className="h-[9mm] w-auto" />
          <p className="text-right text-[7pt] leading-relaxed text-white/80">
            Emitido por {emitidoPor || "—"}
            <br />
            {hoje}
          </p>
        </div>
        <p className="mt-[3mm] text-[7.5pt] font-semibold tracking-[0.2em] text-white/70 uppercase">Manutenção de equipamentos</p>
        <h1 className="text-[17pt] leading-tight font-bold tracking-tight">Manutenções pendentes de faturamento</h1>
        <div className="mt-[3.5mm] flex flex-wrap gap-[2mm] text-[7.5pt] font-semibold">
          <span className="rounded-full bg-white/15 px-[3mm] py-[1mm]">{cliente || "Todos os clientes"}</span>
          {regional !== null && (
            <span className="rounded-full bg-white/15 px-[3mm] py-[1mm]">{regional || "Sem regional"}</span>
          )}
          <span className="rounded-full bg-white/15 px-[3mm] py-[1mm]">{periodo}</span>
          <span className="rounded-full bg-[#F2B33D] px-[3mm] py-[1mm] text-[#3A2A00]">Posição em {hoje}</span>
        </div>
      </header>

      <div className="px-[8mm] pb-[6mm]">
        <div className="mt-[4mm] grid grid-cols-4 gap-[3mm]">
          <Numero rotulo="Pendente" valor={emReais(r.valor)} detalhe={`${r.oms} OMs em ${r.bms} BMs`} forte />
          <Numero
            rotulo="Mês mais antigo"
            valor={r.maisAntigo ? rotuloDaReferencia(r.maisAntigo) : "—"}
            detalhe={`${r.porMes.length} ${r.porMes.length === 1 ? "mês" : "meses"} em aberto`}
          />
          <Numero rotulo="Enviado, esperando nota" valor={emReais(enviado?.valor ?? 0)} detalhe={`${enviado?.bms ?? 0} BMs`} />
          <Numero rotulo="Fechado, a enviar" valor={emReais(fechado?.valor ?? 0)} detalhe={`${fechado?.bms ?? 0} BMs`} />
        </div>

        <Titulo numero="1">Resumo por mês</Titulo>
        <table className="w-full border-collapse">
          <thead className="bg-[#F6F7FA] text-[#4A5368]">
            <tr>
              <th className={th}>Mês de referência</th>
              <th className={`${th} text-right`}>BMs</th>
              <th className={`${th} text-right`}>OMs</th>
              <th className={`${th} text-right`}>Valor</th>
              <th className={`${th} text-right`}>% do total</th>
            </tr>
          </thead>
          <tbody>
            {r.porMes.map((m) => (
              <tr key={m.mes} className="break-inside-avoid">
                <td className={`${td} font-medium`}>{m.rotulo}</td>
                <td className={`${td} ${num}`}>{m.bms}</td>
                <td className={`${td} ${num}`}>{m.oms}</td>
                <td className={`${td} ${num}`}>{emReais(m.valor)}</td>
                <td className={`${td} ${num} text-[#4A5368]`}>{pct(m.valor, r.valor)}</td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="px-[1.5mm] py-[1.2mm]">Total</td>
              <td className={`px-[1.5mm] py-[1.2mm] ${num}`}>{r.bms}</td>
              <td className={`px-[1.5mm] py-[1.2mm] ${num}`}>{r.oms}</td>
              <td className={`px-[1.5mm] py-[1.2mm] ${num}`}>{emReais(r.valor)}</td>
              <td className={`px-[1.5mm] py-[1.2mm] ${num}`}>100%</td>
            </tr>
          </tbody>
        </table>

        <div className="grid grid-cols-2 gap-[5mm]">
          <div>
            <Titulo numero="2">Por regional e base</Titulo>
            <table className="w-full border-collapse">
              <thead className="bg-[#F6F7FA] text-[#4A5368]">
                <tr>
                  <th className={th}>Base</th>
                  <th className={`${th} text-right`}>OMs</th>
                  <th className={`${th} text-right`}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {r.porRegional.map((x) => (
                  <RegionalEBases key={x.regional || "sem"} x={x} td={td} num={num} />
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <Titulo numero="3">Por tipo de equipamento</Titulo>
            <table className="w-full border-collapse">
              <thead className="bg-[#F6F7FA] text-[#4A5368]">
                <tr>
                  <th className={th}>Tipo</th>
                  <th className={`${th} text-right`}>OMs</th>
                  <th className={`${th} text-right`}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {r.porTipo.map((x) => (
                  <tr key={x.tipo} className="break-inside-avoid">
                    <td className={td}>{x.tipo}</td>
                    <td className={`${td} ${num}`}>{x.oms}</td>
                    <td className={`${td} ${num}`}>{emReais(x.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <Titulo numero="4">Detalhe mês a mês</Titulo>
        {meses.map((m) => (
          <section key={m.mes} className="mb-[4mm]">
            <div className="flex items-baseline justify-between rounded-[1.5mm] bg-[#EEF2FB] px-[3mm] py-[1.5mm] break-after-avoid">
              <p className="text-[8.5pt] font-bold text-[#253F93]">{m.rotulo}</p>
              <p className="text-[8.5pt] font-bold text-[#253F93] tabular-nums">{emReais(m.valor)}</p>
            </div>
            <table className="w-full border-collapse">
              <thead className="text-[#4A5368]">
                <tr>
                  <th className={`${th} w-[17mm]`}>Data</th>
                  <th className={`${th} w-[17mm]`}>Proposta</th>
                  <th className={`${th} w-[17mm]`}>Nº OM</th>
                  <th className={`${th} w-[21mm]`}>Patrimônio</th>
                  <th className={th}>Equipamento</th>
                  <th className={`${th} w-[24mm] text-right`}>Valor</th>
                </tr>
              </thead>
              {m.boletins.map((b) => (
                <tbody key={b.boletim_id} className="break-inside-avoid">
                  <tr>
                    <td colSpan={5} className="border-b border-[#DCE1EC] px-[1.5mm] pt-[2mm] pb-[0.8mm] text-[7.5pt] font-semibold">
                      {b.base}
                      <span className="font-normal text-[#4A5368]">
                        {" "}
                        · {b.documento} · {ROTULO_PENDENTE[b.situacao].toLowerCase()}
                      </span>
                    </td>
                    <td className={`border-b border-[#DCE1EC] px-[1.5mm] pt-[2mm] pb-[0.8mm] text-[7.5pt] font-semibold ${num}`}>
                      {emReais(b.valor)}
                    </td>
                  </tr>
                  {b.oms.map((o) => (
                    <tr key={o.om}>
                      <td className={`${td} whitespace-nowrap`}>{dataCurta(o.data)}</td>
                      <td className={td}>{o.om}</td>
                      <td className={td}>{o.om_retirada || "—"}</td>
                      <td className={`${td} whitespace-nowrap`}>{o.patrimonio || "—"}</td>
                      <td className={td}>{o.equipamento || "—"}</td>
                      <td className={`${td} ${num}`}>{emReais(o.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </section>
        ))}

        <div className="mt-[6mm] flex items-center justify-between rounded-[2.5mm] px-[4mm] py-[3mm] text-white break-inside-avoid" style={{ background: AZUL }}>
          <p className="text-[8pt] font-semibold tracking-[0.08em] uppercase">Total pendente de faturamento</p>
          <p className="text-[15pt] font-bold tabular-nums">{emReais(r.valor)}</p>
        </div>
        <p className="mt-[3mm] text-[6.5pt] text-[#7A8294]">
          Nova Opção 2008 Máquinas e Serviços Ltda · OMs de boletins de medição fechados ou enviados ao cliente e ainda
          não faturados, na posição do dia da emissão.
        </p>
      </div>
    </div>
  );
}

function RegionalEBases({
  x,
  td,
  num,
}: {
  x: ResumoDosPendentes["porRegional"][number];
  td: string;
  num: string;
}) {
  return (
    <>
      <tr className="break-inside-avoid bg-[#F6F7FA] font-semibold">
        <td className="px-[1.5mm] py-[1mm]">{x.regional || "Sem regional"}</td>
        <td className={`px-[1.5mm] py-[1mm] ${num}`}>{x.oms}</td>
        <td className={`px-[1.5mm] py-[1mm] ${num}`}>{emReais(x.valor)}</td>
      </tr>
      {x.bases.map((b) => (
        <tr key={b.base} className="break-inside-avoid">
          <td className={`${td} pl-[3mm]`}>{b.base}</td>
          <td className={`${td} ${num}`}>{b.oms}</td>
          <td className={`${td} ${num}`}>{emReais(b.valor)}</td>
        </tr>
      ))}
    </>
  );
}
