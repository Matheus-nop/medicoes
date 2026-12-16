import Link from "next/link";
import { Suspense } from "react";
import { CartaoDoQuadro, CartaoIndicador, Cabecalho, ESTILO_BOTAO, Painel, Progresso, Selo, Vazio } from "@/components/ui";
import { rotuloDaReferencia } from "@/lib/medicoes/arquivo";
import { emReais } from "@/lib/medicoes/dinheiro";
import {
  DIAS_PARA_ENVIAR,
  ROTULO_PENDENTE,
  atrasadoParaEnviar,
  boletinsDosPendentes,
  diasDesde,
  enderecoDoRecorte,
  type FiltroDosPendentes,
} from "@/lib/medicoes/pendentes";
import { dataCurta } from "../formato";
import type { CargaDosPendentes } from "./dados";
import { FiltrosDosPendentes } from "./filtros";


/** Uma linha de rótulo, valor e a barra do quanto ela pesa no total. */
function Linha({ rotulo, detalhe, valor, total }: { rotulo: string; detalhe: string; valor: number; total: number }) {
  return (
    <li className="px-4 py-2.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium" title={rotulo}>
          {rotulo}
        </span>
        <span className="font-semibold tabular-nums">{emReais(valor)}</span>
      </div>
      <p className="text-xs text-texto-3">{detalhe}</p>
      <Progresso fracao={total > 0 ? valor / total : 0} />
    </li>
  );
}

const oms = (n: number) => `${n} OM${n === 1 ? "" : "s"}`;
const bms = (n: number) => `${n} BM${n === 1 ? "" : "s"}`;

/** A tela, separada da carga para se poder ver com dados de exemplo. */
export function TelaDosPendentes({ f, carga, hoje = new Date() }: { f: FiltroDosPendentes; carga: CargaDosPendentes; hoje?: Date }) {
  if (!carga.ok) {
    return (
      <div className="rounded-lg border border-borda bg-superficie p-8 text-center">
        <p className="font-medium">Não foi possível carregar os pendentes</p>
        <p className="mt-1 text-sm text-texto-2">{carga.erro}</p>
      </div>
    );
  }
  const { resumo: r, linhas } = carga;
  const endereco = enderecoDoRecorte(f);
  const fechado = r.porSituacao.find((s) => s.situacao === "fechado");
  const enviado = r.porSituacao.find((s) => s.situacao === "enviado");
  const meses = boletinsDosPendentes(linhas);
  const atrasados = new Set(linhas.filter((l) => atrasadoParaEnviar(l, hoje)).map((l) => l.boletim_id)).size;

  return (
    <div className="space-y-5">
      <Cabecalho
        titulo="Pendentes de faturamento"
        resumo="O medido que ainda não virou nota: OMs de BM fechado ou enviado, menos as marcadas como faturadas."
        acoes={
          linhas.length > 0 && (
            <>
              <a href={`/pendentes/planilha${endereco}`} className={ESTILO_BOTAO.contorno} download>
                Planilha (.xlsx)
              </a>
              <Link href={`/pendentes/folha${endereco}`} className={ESTILO_BOTAO.primario}>
                Relatório em PDF
              </Link>
            </>
          )
        }
      />

      <Suspense>
        <FiltrosDosPendentes
          clientes={carga.clientes}
          regionais={carga.regionais}
          meses={carga.meses}
          cliente={f.cliente}
          regional={f.regional}
          de={f.de}
          ate={f.ate}
        />
      </Suspense>

      {linhas.length === 0 ? (
        <Vazio>
          Nada pendente neste recorte. Se faltar um mês que você esperava ver, o BM dele ainda está aberto — feche
          em BMs em aberto.
        </Vazio>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CartaoIndicador
              rotulo="Pendente de faturamento"
              valor={emReais(r.valor)}
              detalhe={`${oms(r.oms)} em ${bms(r.bms)}`}
              compacto
            />
            <CartaoIndicador
              rotulo="Mês mais antigo"
              valor={r.maisAntigo ? rotuloDaReferencia(r.maisAntigo) : "—"}
              detalhe={`${r.porMes.length} ${r.porMes.length === 1 ? "mês" : "meses"} com pendente`}
              compacto
            />
            <CartaoIndicador
              rotulo="Fechado, não enviado"
              valor={emReais(fechado?.valor ?? 0)}
              detalhe={
                atrasados > 0
                  ? `${bms(fechado?.bms ?? 0)} · ${atrasados} há mais de ${DIAS_PARA_ENVIAR} dias`
                  : bms(fechado?.bms ?? 0)
              }
              destaque={atrasados > 0}
              compacto
            />
            <CartaoIndicador
              rotulo="Enviado, esperando nota"
              valor={emReais(enviado?.valor ?? 0)}
              detalhe={bms(enviado?.bms ?? 0)}
              compacto
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Painel titulo="Por mês" descricao="Mês de referência do BM, do mais antigo ao mais novo">
              <ul className="divide-y divide-borda">
                {r.porMes.map((m) => (
                  <Linha key={m.mes} rotulo={m.rotulo} detalhe={`${oms(m.oms)} · ${bms(m.bms)}`} valor={m.valor} total={r.valor} />
                ))}
              </ul>
            </Painel>
            {r.porRegional.length === 1 ? (
              // Uma regional só: a barra dela seria 100%, e o que interessa é a base.
              <Painel titulo="Por base" descricao={`${r.porRegional[0].regional || "Sem regional"} · do maior valor ao menor`}>
                <ul className="divide-y divide-borda">
                  {r.porRegional[0].bases.map((b) => (
                    <Linha key={b.base} rotulo={b.base} detalhe={`${oms(b.oms)} · ${bms(b.bms)}`} valor={b.valor} total={r.valor} />
                  ))}
                </ul>
              </Painel>
            ) : (
              <Painel titulo="Por regional" descricao="Na ordem das regiões do controle">
                <ul className="divide-y divide-borda">
                  {r.porRegional.map((x) => (
                    <Linha
                      key={x.regional || "sem"}
                      rotulo={x.regional || "Sem regional"}
                      detalhe={`${x.bases.length} base${x.bases.length === 1 ? "" : "s"} · ${oms(x.oms)}`}
                      valor={x.valor}
                      total={r.valor}
                    />
                  ))}
                </ul>
              </Painel>
            )}
            <Painel titulo="Por tipo de equipamento" descricao="Do maior valor ao menor">
              <ul className="divide-y divide-borda">
                {r.porTipo.map((x) => (
                  <Linha key={x.tipo} rotulo={x.tipo} detalhe={oms(x.oms)} valor={x.valor} total={r.valor} />
                ))}
              </ul>
            </Painel>
          </div>

          {meses.map((m) => (
            <Painel
              key={m.mes}
              titulo={m.rotulo}
              descricao={`${bms(m.boletins.length)} · ${oms(m.boletins.reduce((t, b) => t + b.oms.length, 0))}`}
              acoes={<span className="text-sm font-semibold tabular-nums">{emReais(m.valor)}</span>}
            >
              <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                {m.boletins.map((b) => {
                  const dias = diasDesde(b.desde, hoje);
                  const atrasado = atrasadoParaEnviar(b, hoje);
                  return (
                    <CartaoDoQuadro
                      key={b.boletim_id}
                      href={`/boletins/${b.boletim_id}`}
                      titulo={b.base}
                      subtitulo={`${b.documento}${b.regional ? ` · ${b.regional}` : ""}`}
                      selo={
                        <Selo tom={atrasado ? "aviso" : b.situacao === "enviado" ? "transito" : "neutro"}>
                          {b.situacao === "enviado" ? "Enviado" : "Fechado"}
                        </Selo>
                      }
                      linhas={[
                        { rotulo: "OMs pendentes", valor: b.oms.length },
                        {
                          rotulo: ROTULO_PENDENTE[b.situacao],
                          valor: dias === null ? "—" : `desde ${dataCurta(b.desde)} (${dias} d)`,
                        },
                      ]}
                      destaque={{ rotulo: "Pendente", valor: emReais(b.valor) }}
                      rodape={
                        atrasado ? (
                          <span className="text-manutencao">
                            Fechado há mais de {DIAS_PARA_ENVIAR} dias: envie, ou marque se já foi.
                          </span>
                        ) : undefined
                      }
                    />
                  );
                })}
              </div>
            </Painel>
          ))}
        </>
      )}
    </div>
  );
}
