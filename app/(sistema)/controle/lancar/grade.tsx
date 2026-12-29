"use client";

import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState, useTransition } from "react";
import {
  Aviso,
  Botao,
  CAMPO,
  Campo,
  CartaoIndicador,
  Painel,
  Progresso,
} from "@/components/ui";
import { emReais } from "@/lib/medicoes/dinheiro";
import {
  CATEGORIAS,
  ROTULO_CATEGORIA,
  abaComoTexto,
  abaDaMedicao,
  daPlanilhaParaOMes,
  doEmAbertoParaOMes,
  formatoDaAba,
  lerAbaEmAberto,
  lerColagemDoMes,
  lerNumero,
  nomeDaAbaDaMedicao,
  soma,
  type CelulaImportada,
  type Categoria,
  type Celula,
  type Periodo,
  type Regiao,
} from "@/lib/medicoes/controle";
import { abrirPeriodo, criarRegiao, encerrarRegiao, lancar, reabrirRegiao, type CelulaLancada } from "../acoes";

/** Uma linha de `controle_valores`, para o histórico da grade. */
export interface Lancamento {
  id: number;
  regiao_id: number;
  regiao: string;
  categoria: string;
  medido: number;
  faturado: number;
  em: string;
  quem_nome: string;
}

type Par = { medido: string; faturado: string };
type Valores = Record<string, Par>;

const chave = (regiaoId: number, c: Categoria) => `${regiaoId}:${c}`;

const COR_CATEGORIA: Record<Categoria, string> = {
  manutencao: "bg-cat-manutencao",
  locacao: "bg-cat-locacao",
  indenizacao: "bg-cat-indenizacao",
};

/** Como o campo mostra o número: "78.537,00"; zero é vazio. */
const noCampo = (v: number | null | undefined) =>
  v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";

const valor = (t: string) => lerNumero(t) ?? 0;

function dasCelulas(regioes: Regiao[], celulas: Celula[]): Valores {
  const v: Valores = {};
  for (const r of regioes) for (const c of CATEGORIAS) v[chave(r.id, c)] = { medido: "", faturado: "" };
  for (const x of celulas) {
    v[chave(x.regiao_id, x.categoria)] = { medido: noCampo(x.medido), faturado: noCampo(x.faturado) };
  }
  return v;
}

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * O quadro do mês: um cartão por base e, em cada categoria, o saldo que veio
 * do mês anterior (calculado, só leitura) e os dois campos do mês — medido e
 * faturado. O saldo do cartão é anterior + medido − faturado, e é ele que
 * passa para o mês seguinte.
 *
 * Salva só o que mudou — cada campo alterado é um lançamento novo, e o anterior
 * fica no histórico (a tabela é append-only).
 */
export function Grade({
  periodo,
  anterior,
  regioes,
  celulas,
  historico,
  podeLancar,
  anteriorId = null,
  celulasDoAnterior = [],
  manutencaoDosBoletins = false,
}: {
  periodo: Periodo;
  /** O rótulo do mês anterior ("Agosto 2026"), para dizer de onde veio o saldo. */
  anterior: string | null;
  /** As do mês: a encerrada só vem quando ainda tem saldo, marcada (`regioesDoLancamento`). */
  regioes: (Regiao & { encerrada?: boolean })[];
  celulas: Celula[];
  historico: Lancamento[];
  /** O papel é do faturamento ou da diretoria (a 0011). Quem não é, só lê. */
  podeLancar: boolean;
  /** O período anterior e as células dele: onde a compensação da importação é lançada. */
  anteriorId?: number | null;
  celulasDoAnterior?: Celula[];
  /**
   * Do mês de início em diante (0029), a manutenção vem dos boletins: aparece
   * sem campo, não se salva e a importação da planilha não a preenche.
   */
  manutencaoDosBoletins?: boolean;
}) {
  // As categorias que se digitam neste mês.
  const digitadas = (c: Categoria) => !(manutencaoDosBoletins && c === "manutencao");
  const router = useRouter();
  const inicial = useMemo(() => dasCelulas(regioes, celulas), [regioes, celulas]);
  const [valores, setValores] = useState<Valores>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  // O saldo que veio: é da view, não se digita.
  const veio = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of celulas) m.set(chave(x.regiao_id, x.categoria), Number(x.saldo_anterior ?? 0));
    return m;
  }, [celulas]);
  // A compensação da importação (crédito de uma categoria abatendo outra, de
  // meses antigos) é lançada no mês anterior ao salvar. Até lá, o quadro já
  // mostra o saldo que veio com ela, para a conta do cartão bater com a aba.
  const [compensacoes, setCompensacoes] = useState<
    { regiaoId: number; regiao: string; categoria: Categoria; faturado: number }[]
  >([]);
  const veioDe = (k: string) =>
    (veio.get(k) ?? 0) -
    compensacoes.filter((x) => chave(x.regiaoId, x.categoria) === k).reduce((t, x) => t + x.faturado, 0);

  const mudadas: CelulaLancada[] = regioes.flatMap((r) =>
    CATEGORIAS.filter(digitadas).flatMap((c) => {
      const k = chave(r.id, c);
      const a = valores[k];
      const b = inicial[k];
      if (valor(a.medido) === valor(b.medido) && valor(a.faturado) === valor(b.faturado)) return [];
      return [{ regiaoId: r.id, categoria: c, medido: valor(a.medido), faturado: valor(a.faturado) }];
    }),
  );
  const invalidas = Object.values(valores).filter(
    (p) =>
      (p.medido.trim() && lerNumero(p.medido) === null) ||
      (p.faturado.trim() && lerNumero(p.faturado) === null),
  ).length;

  // A conta viva de uma base, ou do mês inteiro, com o que está digitado.
  const conta = (ids: number[], cats: Categoria[] = CATEGORIAS) => {
    let a = 0;
    let m = 0;
    let f = 0;
    for (const id of ids) {
      for (const c of cats) {
        const k = chave(id, c);
        a += veioDe(k);
        m += valor(valores[k].medido);
        f += valor(valores[k].faturado);
      }
    }
    return soma(a, m, f);
  };
  const todas = regioes.map((r) => r.id);
  const total = conta(todas);

  function mudar(k: string, campo: keyof Par, texto: string) {
    setValores((v) => ({ ...v, [k]: { ...v[k], [campo]: texto } }));
  }

  // A aba "medições em aberto": uma linha por mês ainda em aberto em cada
  // região. O medido é o das linhas do mês, o saldo é o da aba, e o faturado
  // é o que saiu do saldo (lib/medicoes/controle.ts, doEmAbertoParaOMes).
  function importarEmAberto(texto: string) {
    const leitura = lerAbaEmAberto(
      texto,
      regioes.map((r) => r.nome),
      periodo.mes,
    );
    if (leitura.regioes.length === 0) {
      setErro("Não achei nenhuma região cadastrada nesta aba de medições em aberto.");
      return;
    }
    const id = new Map(regioes.map((r) => [r.nome, r.id]));
    const lidas = doEmAbertoParaOMes(leitura, (reg, c) => veio.get(chave(id.get(reg)!, c)) ?? 0);
    const convertidas = lidas.celulas.filter((x) => digitadas(x.categoria));
    // A compensação entre categorias mexe na manutenção quando ela entra no
    // par: com a manutenção vinda dos boletins, não há onde lançá-la.
    const acertos = manutencaoDosBoletins ? [] : lidas.compensacoes;
    // Sem o período anterior no sistema não há onde lançar a compensação: ela
    // volta a ser ajuste no medido, como antes.
    setCompensacoes(
      anteriorId ? acertos.map((x) => ({ ...x, regiaoId: id.get(x.regiao)! })) : [],
    );
    setValores((v) => {
      const novo = { ...v };
      for (const x of convertidas) {
        novo[chave(id.get(x.regiao)!, x.categoria)] = {
          medido: noCampo(x.medido),
          faturado: noCampo(x.faturado),
        };
      }
      return novo;
    });
    setAjustes([]);
    const ajustadas = convertidas.filter((x) => x.ajuste > 0);
    const regioesCompensadas = [...new Set(acertos.map((x) => x.regiao))];
    const faltam = regioes.filter((r) => !leitura.regioes.some((x) => x.regiao === r.nome)).map((r) => r.nome);
    const mesDaMedicao = periodo.rotulo.split(" ")[0].toLowerCase();
    setImportando(false);
    setErro(null);
    setRecado(
      `${leitura.regioes.length} região(ões) preenchida(s) da aba de medições em aberto${aba ? ` (${aba})` : ""}: ` +
        `medido = as linhas de ${mesDaMedicao}; o saldo que fica = o SALDO A FATURAR da aba; ` +
        `faturado = o que saiu do saldo do mês anterior. Confira e salve.` +
        (anteriorId && regioesCompensadas.length
          ? ` Compensação entre categorias de meses antigos (${regioesCompensadas.join(", ")}): vai para ${
              anterior ?? "o mês anterior"
            } ao salvar, e ${mesDaMedicao} fica igual à planilha.`
          : "") +
        (ajustadas.length
          ? ` Saldo que voltou sem medição nova (entrou como ajuste no medido): ${ajustadas
              .map((x) => `${x.regiao} · ${ROTULO_CATEGORIA[x.categoria]} (${emReais(x.ajuste)})`)
              .join("; ")}.`
          : "") +
        (faltam.length ? ` Não aparecem na aba (ficaram como estavam): ${faltam.join(", ")}.` : "") +
        (leitura.desconhecidas.length
          ? ` Ficaram de fora, por não estarem cadastradas: ${leitura.desconhecidas.join(", ")}.`
          : ""),
    );
  }

  // ── A importação da planilha ──────────────────────────────
  // Enquanto a planilha existir: lê a aba do mês (do .xlsx ou colada),
  // converte a foto dela para o mês do sistema e PREENCHE o quadro — quem
  // salva é a pessoa, depois de conferir.
  const [importando, setImportando] = useState(false);
  const [abas, setAbas] = useState<{ nome: string; linhas: unknown[][] }[]>([]);
  const [aba, setAba] = useState("");
  const [colagem, setColagem] = useState("");
  const [ajustes, setAjustes] = useState<CelulaImportada[]>([]);

  async function lerArquivo(arquivo: File) {
    setErro(null);
    try {
      // Carregado só quando se usa: a tela de todo dia não paga pelo leitor.
      const { default: lerXlsx } = await import("read-excel-file/browser");
      const folhas = (await lerXlsx(arquivo)) as unknown as { sheet: string; data: unknown[][] }[];
      const lidas = folhas.map((f) => ({ nome: f.sheet, linhas: f.data }));
      setAbas(lidas);
      setAba(abaDaMedicao(lidas.map((l) => l.nome), periodo.mes) ?? "");
    } catch {
      setErro("Não consegui ler o arquivo. Confira se é a planilha .xlsx de controle de medições.");
    }
  }

  function importar() {
    const texto = abas.length ? abaComoTexto(abas.find((a) => a.nome === aba)?.linhas ?? []) : colagem;
    if (formatoDaAba(texto) === "em_aberto") return importarEmAberto(texto);
    const { linhas, desconhecidas } = lerColagemDoMes(
      texto,
      regioes.map((r) => r.nome),
    );
    if (linhas.length === 0) {
      setErro(
        `Não achei nenhuma base nesta aba. A medição de ${periodo.rotulo.toLowerCase()} está na aba ${nomeDaAbaDaMedicao(periodo.mes)}.`,
      );
      return;
    }
    const id = new Map(regioes.map((r) => [r.nome, r.id]));
    setCompensacoes([]);
    const convertidas = daPlanilhaParaOMes(linhas, (reg, c) => veio.get(chave(id.get(reg)!, c)) ?? 0).filter((x) =>
      digitadas(x.categoria),
    );
    setValores((v) => {
      const novo = { ...v };
      for (const x of convertidas) {
        novo[chave(id.get(x.regiao)!, x.categoria)] = {
          medido: noCampo(x.medido),
          faturado: noCampo(x.faturado),
        };
      }
      return novo;
    });
    const negativos = convertidas.filter((x) => x.medido < 0);
    setAjustes(negativos);
    setImportando(false);
    setErro(null);
    setRecado(
      `${linhas.length} base(s) preenchida(s) da planilha${aba ? ` (aba ${aba})` : ""}. O medido de cada ` +
        `uma é o da planilha menos o saldo do mês anterior, e o saldo que fica é o mesmo da planilha. ` +
        "Confira e salve." +
        (desconhecidas.length ? ` Ficaram de fora, por não estarem cadastradas: ${desconhecidas.join(", ")}.` : ""),
    );
  }

  function salvar() {
    setErro(null);
    iniciar(async () => {
      // A compensação primeiro, no mês anterior: o valor do mês de lá com o
      // faturado acertado (a célula nova vale por cima da antiga).
      if (compensacoes.length && anteriorId) {
        const deLa = compensacoes.map((x) => {
          const c = celulasDoAnterior.find((y) => y.regiao_id === x.regiaoId && y.categoria === x.categoria);
          return {
            regiaoId: x.regiaoId,
            categoria: x.categoria,
            medido: Number(c?.medido ?? 0),
            faturado: Number(c?.faturado ?? 0) + x.faturado,
          };
        });
        const comp = await lancar(
          anteriorId,
          deLa,
          `compensação entre categorias de meses antigos (importação de ${periodo.rotulo.toLowerCase()})`,
        );
        if (!comp.ok) {
          setErro(comp.erro ?? "Não deu certo.");
          return;
        }
        setCompensacoes([]);
      }
      if (mudadas.length === 0) {
        setRecado(`Compensação lançada em ${anterior ?? "o mês anterior"}. O painel já mostra.`);
        router.refresh();
        return;
      }
      const res = await lancar(periodo.id, mudadas);
      if (!res.ok) {
        setErro(res.erro ?? "Não deu certo.");
        return;
      }
      setRecado(`${res.lancadas} campo(s) lançado(s). O painel já mostra.`);
      router.refresh();
    });
  }

  const entrada = (k: string, campo: keyof Par, rotulo: string) => {
    const t = valores[k][campo];
    const ruim = t.trim() !== "" && lerNumero(t) === null;
    const mudou = valor(t) !== valor(inicial[k][campo]);
    return (
      <input
        value={t}
        onChange={(e) => mudar(k, campo, e.target.value)}
        readOnly={!podeLancar}
        inputMode="decimal"
        aria-label={rotulo}
        aria-invalid={ruim}
        placeholder="—"
        className={`${CAMPO} h-8 w-full min-w-0 px-2 text-right text-xs tabular-nums ${
          ruim ? "border-manutencao" : mudou ? "border-acento bg-acento-fraco" : ""
        }`}
      />
    );
  };

  const deOnde = anterior ? `Saldo de ${anterior.split(" ")[0].toLowerCase()}` : "Saldo anterior";

  return (
    <div className="space-y-4">
      {erro && (
        <Aviso tom="erro" aoFechar={() => setErro(null)}>
          {erro}
        </Aviso>
      )}
      {recado && (
        <Aviso tom="ok" aoFechar={() => setRecado(null)}>
          {recado}
        </Aviso>
      )}

      {/* ── O mês inteiro, ao vivo enquanto se digita ────────── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoIndicador
          compacto
          rotulo={deOnde}
          valor={emReais(total.anterior)}
          detalhe="vem sozinho do mês anterior"
        />
        <CartaoIndicador compacto rotulo="Medido no mês" valor={emReais(total.medido)} cor="bg-acento" />
        <CartaoIndicador compacto rotulo="Faturado no mês" valor={emReais(total.faturado)} cor="bg-disponivel">
          <Progresso fracao={total.fracao} cor="bg-disponivel" />
        </CartaoIndicador>
        <CartaoIndicador
          compacto
          rotulo="Saldo a faturar"
          valor={<span className="text-saldo">{emReais(total.saldo)}</span>}
          cor="bg-saldo"
          detalhe="passa para o mês seguinte"
        />
      </div>

      <Painel
        titulo={`Medições de ${periodo.rotulo}`}
        descricao={
          `${deOnde} + medido no mês − faturado no mês = saldo, base a base.` +
          (manutencaoDosBoletins
            ? ` A manutenção vem dos boletins: o medido é o dos BMs de ${periodo.rotulo.split(" ")[0].toLowerCase()} fechados, e o faturado é o das notas marcadas no mês seguinte.`
            : "")
        }
        acoes={
          podeLancar && (
            <>
              <Botao variante="discreto" onClick={() => setImportando((x) => !x)} disabled={salvando}>
                Importar da planilha
              </Botao>
              <Botao
                variante="discreto"
                onClick={() => {
                  setValores(inicial);
                  setAjustes([]);
                  setCompensacoes([]);
                }}
                disabled={salvando || (mudadas.length === 0 && compensacoes.length === 0)}
              >
                Desfazer
              </Botao>
              <Botao
                variante="primario"
                onClick={salvar}
                disabled={salvando || (mudadas.length === 0 && compensacoes.length === 0) || invalidas > 0}
              >
                {salvando
                  ? "Salvando…"
                  : mudadas.length + compensacoes.length
                    ? `Salvar ${mudadas.length + compensacoes.length} alteração(ões)`
                    : "Nada mudou"}
              </Botao>
            </>
          )
        }
      >
        {importando && (
          <div className="space-y-3 border-b border-borda bg-superficie-2 p-4">
            <p className="text-xs text-texto-2">
              Escolha a planilha (.xlsx) — a de controle ou a de medições em aberto, que o sistema
              reconhece sozinho — a medição de {periodo.rotulo.toLowerCase()} está
              na aba <strong>{nomeDaAbaDaMedicao(periodo.mes)}</strong>, que vem marcada — ou cole as
              linhas dela. A planilha guarda o medido com o saldo anterior dentro; o
              sistema desconta o saldo que já tem e preenche só o que é do mês. Nada é salvo antes de
              você conferir.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <Campo rotulo="Planilha (.xlsx)">
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => e.target.files?.[0] && lerArquivo(e.target.files[0])}
                  className="block text-xs text-texto-2 file:mr-2 file:rounded-lg file:border file:border-borda file:bg-superficie file:px-3 file:py-1.5 file:text-xs file:font-semibold"
                />
              </Campo>
              {abas.length > 0 && (
                <Campo rotulo="Aba">
                  <select value={aba} onChange={(e) => setAba(e.target.value)} className={CAMPO}>
                    <option value="">Escolha a aba</option>
                    {abas.map((a) => (
                      <option key={a.nome}>{a.nome}</option>
                    ))}
                  </select>
                </Campo>
              )}
            </div>
            {abas.length === 0 && (
              <textarea
                value={colagem}
                onChange={(e) => setColagem(e.target.value)}
                rows={4}
                placeholder="…ou cole aqui as linhas da aba, da coluna REGIÃO até a indenização"
                className="w-full rounded-lg border border-borda bg-superficie p-2 font-mono text-xs outline-none focus:border-acento"
              />
            )}
            <div className="flex gap-2">
              <Botao
                variante="primario"
                onClick={importar}
                disabled={abas.length ? !aba : !colagem.trim()}
              >
                Preencher o quadro
              </Botao>
              <Botao variante="discreto" onClick={() => setImportando(false)}>
                Cancelar
              </Botao>
            </div>
          </div>
        )}

        {compensacoes.length > 0 && (
          <div className="border-b border-borda px-4 py-3">
            <Aviso tom="ok">
              Compensação de meses antigos, que vai para {anterior ?? "o mês anterior"} ao salvar —{" "}
              {[...new Set(compensacoes.map((x) => x.regiao))]
                .map((reg) => {
                  const da = compensacoes.filter((x) => x.regiao === reg);
                  const credito = da.find((x) => x.faturado < 0);
                  const abatida = da.find((x) => x.faturado > 0);
                  return credito && abatida
                    ? `${reg}: crédito de ${emReais(-credito.faturado)} da ${ROTULO_CATEGORIA[credito.categoria].toLowerCase()} abatendo a ${ROTULO_CATEGORIA[abatida.categoria].toLowerCase()}`
                    : reg;
                })
                .join("; ")}
              . O mês de {periodo.rotulo.toLowerCase()} fica igual à planilha.
            </Aviso>
          </div>
        )}

        {ajustes.length > 0 && (
          <div className="border-b border-borda px-4 py-3">
            <Aviso tom="erro" aoFechar={() => setAjustes([])}>
              A planilha zerou {ajustes.length} saldo(s) sem faturar — o medido do mês ficou negativo
              para o saldo bater:{" "}
              {ajustes
                .map((a) => `${a.regiao} · ${ROTULO_CATEGORIA[a.categoria]} (${emReais(a.medido)})`)
                .join("; ")}
              . Confira se foi cancelamento, baixa ou esquecimento antes de salvar.
            </Aviso>
          </div>
        )}

        {/* ── O quadro: um cartão por base ──────────────────── */}
        <div className="grid gap-3 p-4 lg:grid-cols-2 2xl:grid-cols-3">
          {regioes.map((r) => {
            const b = conta([r.id]);
            const mexida = CATEGORIAS.some((c) => {
              const k = chave(r.id, c);
              return (
                valor(valores[k].medido) !== valor(inicial[k].medido) ||
                valor(valores[k].faturado) !== valor(inicial[k].faturado)
              );
            });
            return (
              <section
                key={r.id}
                aria-label={r.nome}
                className={`rounded-xl border bg-superficie p-3 shadow-cartao ${
                  mexida ? "border-acento" : "border-borda"
                }`}
              >
                <header className="flex items-baseline gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {r.nome}
                    {r.encerrada && (
                      <span className="ml-2 text-[11px] font-normal text-manutencao">encerrada — fica até o saldo zerar</span>
                    )}
                  </h3>
                  <span className="text-[11px] text-texto-3">saldo</span>
                  <span className="text-sm font-semibold text-saldo tabular-nums">{emReais(b.saldo)}</span>
                  {podeLancar && !r.encerrada && (
                    <button
                      type="button"
                      disabled={salvando}
                      title={`Tirar ${r.nome} do lançamento a partir de ${periodo.rotulo}`}
                      onClick={() => {
                        const comSaldo = b.saldo !== 0;
                        const aviso =
                          `Remover a região ${r.nome} a partir de ${periodo.rotulo}?\n\n` +
                          "Ela some do lançamento deste mês em diante. Os meses anteriores, o painel e o histórico ficam como estão. Dá para reabrir no pé da página." +
                          (comSaldo
                            ? `\n\nAtenção: ${r.nome} ainda tem saldo de ${emReais(b.saldo)}. Ela continua aparecendo, marcada como encerrada, até o saldo zerar.`
                            : "");
                        if (!window.confirm(aviso)) return;
                        setErro(null);
                        iniciar(async () => {
                          const res = await encerrarRegiao(r.id, periodo.mes);
                          if (!res.ok) return setErro(res.erro ?? "Não deu certo.");
                          router.refresh();
                        });
                      }}
                      className="ml-1 text-[11px] font-semibold text-manutencao underline"
                    >
                      Remover
                    </button>
                  )}
                </header>
                <Progresso fracao={b.fracao} cor="bg-disponivel" />
                <div className="mt-3 grid grid-cols-[minmax(0,5.5rem)_minmax(0,6rem)_1fr_1fr] items-center gap-x-2 gap-y-1.5 text-xs">
                  <span />
                  <span className="text-right text-[11px] text-texto-3">{deOnde}</span>
                  <span className="text-right text-[11px] text-texto-3">Medido</span>
                  <span className="text-right text-[11px] text-texto-3">Faturado</span>
                  {CATEGORIAS.map((c) => {
                    const k = chave(r.id, c);
                    const v = veioDe(k);
                    return (
                      <Fragment key={c}>
                        <span className="flex items-center gap-1.5 truncate text-texto-2">
                          <span className={`size-2 shrink-0 rounded-full ${COR_CATEGORIA[c]}`} />
                          {ROTULO_CATEGORIA[c]}
                        </span>
                        <span
                          className={`truncate text-right tabular-nums ${v ? "font-medium text-texto" : "text-texto-3"}`}
                          title="Calculado: o saldo desta categoria no mês anterior"
                        >
                          {v ? emReais(v) : "—"}
                        </span>
                        {digitadas(c) ? (
                          <>
                            {entrada(k, "medido", `${ROTULO_CATEGORIA[c]} medido no mês — ${r.nome}`)}
                            {entrada(k, "faturado", `${ROTULO_CATEGORIA[c]} faturado no mês — ${r.nome}`)}
                          </>
                        ) : (
                          (["medido", "faturado"] as const).map((campo) => (
                            <span
                              key={campo}
                              title={
                                campo === "medido"
                                  ? "Dos boletins: as OMs dos BMs fechados deste mês, nesta região"
                                  : "Dos boletins: as notas marcadas no mês seguinte, nesta região"
                              }
                              className="truncate rounded-lg border border-dashed border-borda px-2 py-1.5 text-right tabular-nums text-texto-2"
                            >
                              {valor(valores[k][campo]) ? emReais(valor(valores[k][campo])) : "—"}
                            </span>
                          ))
                        )}
                      </Fragment>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </Painel>

      {historico.length > 0 && (
        <Painel titulo="Últimos lançamentos" descricao="Nada se apaga: o número corrigido fica por cima do antigo.">
          <ul className="divide-y divide-borda text-xs">
            {historico.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-3 px-4 py-1.5">
                <span className="font-medium">{h.regiao}</span>
                <span className="text-texto-2">
                  {ROTULO_CATEGORIA[h.categoria as Categoria] ?? h.categoria}
                </span>
                <span className="tabular-nums">
                  medido {emReais(h.medido)} · faturado {emReais(h.faturado)}
                </span>
                <span className="ml-auto text-texto-3">
                  {quando(h.em)} · {h.quem_nome}
                </span>
              </li>
            ))}
          </ul>
        </Painel>
      )}
    </div>
  );
}

/** Abre o período de um mês — ou o controle de um cliente novo. */
export function NovoPeriodo({ cliente, clientes }: { cliente: string; clientes: string[] }) {
  const router = useRouter();
  // O cliente se ESCOLHE na lista: digitado à mão, qualquer diferença abria
  // um cliente novo, sem bases, e o mês nascia sem nada para lançar.
  const [nome, setNome] = useState(cliente);
  const [novo, setNovo] = useState(false);
  // O período é o mês da MEDIÇÃO: em outubro se lança setembro. Por isso a
  // sugestão é o mês passado.
  const [mes, setMes] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [erro, setErro] = useState<string | null>(null);
  const [abrindo, iniciar] = useTransition();

  return (
    <Painel
      titulo="Abrir período"
      descricao="Um por mês, com o nome do mês medido: a medição de setembro (a aba OUT da planilha) é o período Setembro. Cliente novo começa aqui também."
    >
      <form
        className="flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          iniciar(async () => {
            const res = await abrirPeriodo(nome, mes);
            if (!res.ok) {
              setErro(res.erro ?? "Não deu certo.");
              return;
            }
            router.push(
              `/controle/lancar?cliente=${encodeURIComponent(nome.trim())}&periodo=${res.periodoId}`,
            );
          });
        }}
      >
        <Campo rotulo="Cliente" className="min-w-[14rem] flex-1">
          {novo ? (
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value.toUpperCase())}
              placeholder="NOME DO CLIENTE NOVO"
              className={`${CAMPO} w-full`}
            />
          ) : (
            <select
              value={nome}
              onChange={(e) => {
                if (e.target.value === "__novo__") {
                  setNovo(true);
                  setNome("");
                } else setNome(e.target.value);
              }}
              className={`${CAMPO} w-full`}
            >
              {[...new Set([cliente, ...clientes])].map((c) => (
                <option key={c}>{c}</option>
              ))}
              <option value="__novo__">+ Cliente novo…</option>
            </select>
          )}
        </Campo>
        <Campo rotulo="Mês da medição">
          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className={CAMPO}
          />
        </Campo>
        <Botao type="submit" disabled={abrindo || !nome.trim() || !mes}>
          Abrir
        </Botao>
        {erro && <p className="w-full text-xs text-manutencao">{erro}</p>}
      </form>
    </Painel>
  );
}

/** Uma região (ou base) nova no controle do cliente. */
export function NovaRegiao({ cliente }: { cliente: string }) {
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [criando, iniciar] = useTransition();

  return (
    <Painel titulo="Nova região" descricao={`Entra no fim da lista de ${cliente}.`}>
      <form
        className="flex flex-wrap items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setErro(null);
          iniciar(async () => {
            const res = await criarRegiao(cliente, nome);
            if (!res.ok) {
              setErro(res.erro ?? "Não deu certo.");
              return;
            }
            setNome("");
            router.refresh();
          });
        }}
      >
        <Campo rotulo="Nome" className="min-w-[14rem] flex-1">
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="BAIXADA III"
            className={`${CAMPO} w-full`}
          />
        </Campo>
        <Botao type="submit" disabled={criando || !nome.trim()}>
          Incluir
        </Botao>
        {erro && <p className="w-full text-xs text-manutencao">{erro}</p>}
      </form>
    </Painel>
  );
}

/**
 * As regiões encerradas (0028) que já não aparecem neste mês: o nome, desde
 * quando, e "Reabrir" — que as devolve ao lançamento de todos os meses.
 */
export function RegioesEncerradas({ regioes, podeLancar }: { regioes: Regiao[]; podeLancar: boolean }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const desde = (d: string | null | undefined) => (d ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
  return (
    <Painel titulo={`Regiões encerradas · ${regioes.length}`} descricao="Não aparecem mais no lançamento. Os meses em que existiram ficam no painel e no histórico.">
      <ul className="divide-y divide-borda text-sm">
        {regioes.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            <span className="font-medium">{r.nome}</span>
            <span className="text-xs text-texto-3">encerrada desde {desde(r.encerrada_em)}</span>
            {podeLancar && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() =>
                  iniciar(async () => {
                    setErro(null);
                    const res = await reabrirRegiao(r.id);
                    if (!res.ok) return setErro(res.erro ?? "Não deu certo.");
                    router.refresh();
                  })
                }
                className="ml-auto text-xs font-semibold text-acento underline"
              >
                Reabrir
              </button>
            )}
          </li>
        ))}
      </ul>
      {erro && <p className="px-4 pb-3 text-xs text-manutencao">{erro}</p>}
    </Painel>
  );
}
