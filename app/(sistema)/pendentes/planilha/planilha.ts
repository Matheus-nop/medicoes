import ExcelJS from "exceljs";
import { rotuloDaReferencia } from "@/lib/medicoes/arquivo";
import { LOGO_BRANCA_PNG } from "@/lib/medicoes/logo-planilha";
import { ROTULO_PENDENTE, type OmPendente, type ResumoDosPendentes } from "@/lib/medicoes/pendentes";

/**
 * A planilha dos pendentes de faturamento — o mesmo desenho da que foi ao
 * cliente em dezembro/2026: a aba Resumo (faixa azul, logomarca, cartões,
 * por mês, por base e por tipo) e a aba Manutenções, uma linha por OM, com
 * filtro e o total que acompanha o filtro.
 *
 * Os números do resumo são fórmulas sobre a aba Manutenções (corrigiu lá,
 * muda aqui), cada uma já com o resultado gravado: o visualizador do celular
 * não recalcula, e sem o resultado mostraria a célula vazia.
 */

const AZUL = "FF253F93";
const AZUL_F = "FFEEF2FB";
const CINZA = "FFF6F7FA";
const BORDA = "FFDCE1EC";
const TXT = "FF141B2D";
const TXT2 = "FF4A5368";
const TXT3 = "FF7A8294";
const CLARO = "FFD9E0F2";
const AMARELO = "FFF2B33D";
const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"–"';
const FONTE = "Calibri";

const preenche = (c: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb: c } });
const fino: Partial<ExcelJS.Border> = { style: "thin", color: { argb: BORDA } };
const fonte = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: FONTE, size: 10, color: { argb: TXT }, ...o });
const L = (c: number) => {
  let s = "";
  for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

/** "2026-10-06" → a data no meio do dia, para o fuso não puxar para o dia antes. */
const data = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};

export async function montarPlanilha({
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
}): Promise<{ buffer: ArrayBuffer; nome: string }> {
  const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const recorte = [cliente || "Todos os clientes", regional === null ? null : regional || "Sem regional", periodo]
    .filter(Boolean)
    .join(" · ");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Medições e Contratos · Grupo Nova Opção";
  wb.created = new Date();

  /* ── Aba Resumo (vem primeiro, mas usa a faixa da outra) ───────────── */
  const rs = wb.addWorksheet("Resumo", {
    views: [{ showGridLines: false }],
    properties: { tabColor: { argb: AMARELO } },
    pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  /* ── Aba Manutenções ───────────────────────────────────────────────── */
  const ws = wb.addWorksheet("Manutenções", {
    views: [{ showGridLines: false, state: "frozen", xSplit: 2, ySplit: 5 }],
    properties: { tabColor: { argb: AZUL } },
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const CAB = ["Mês", "Data", "Equipamento", "Tipo", "Patrimônio", "Proposta", "Nº OM", "OM entrega", "Regional", "Base", "BM", "Situação", "Valor"];
  const LARG = [15, 11, 34, 22, 13, 12, 12, 12, 14, 44, 26, 22, 14];
  LARG.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (const n of [1, 2]) for (let c = 1; c <= CAB.length; c++) ws.getCell(n, c).fill = preenche(AZUL);
  ws.getRow(1).height = 30;
  ws.getRow(2).height = 20;
  Object.assign(ws.getCell("A1"), { value: "Manutenções pendentes de faturamento", font: fonte({ bold: true, size: 16, color: { argb: "FFFFFFFF" } }), alignment: { vertical: "middle", indent: 1 } });
  Object.assign(ws.getCell("A2"), { value: `${recorte} · uma linha por OM — filtre à vontade`, font: fonte({ size: 10, color: { argb: CLARO } }), alignment: { vertical: "top", indent: 1 } });
  ws.getRow(3).height = 8;

  const H = 5;
  const P = 6;
  const U = Math.max(P, P + linhas.length - 1);
  Object.assign(ws.getCell("A4"), { value: "Total no filtro", font: fonte({ bold: true, size: 9, color: { argb: TXT3 } }) });
  Object.assign(ws.getCell("C4"), {
    value: { formula: `SUBTOTAL(109,M${P}:M${U})`, result: r.valor },
    numFmt: MOEDA,
    font: fonte({ bold: true, size: 12, color: { argb: AZUL } }),
  });
  Object.assign(ws.getCell("D4"), {
    value: { formula: `SUBTOTAL(103,C${P}:C${U})&" manutenções"`, result: `${r.oms} manutenções` },
    font: fonte({ size: 9, color: { argb: TXT2 } }),
  });
  ws.getRow(4).height = 20;

  const ESQUERDA = new Set([3, 4, 10, 11, 12]);
  CAB.forEach((t, i) => {
    const x = ws.getCell(H, i + 1);
    x.value = t;
    x.font = fonte({ bold: true, color: { argb: "FFFFFFFF" } });
    x.fill = preenche(AZUL);
    x.alignment = { horizontal: ESQUERDA.has(i + 1) ? "left" : "center", vertical: "middle", wrapText: true };
  });
  ws.getRow(H).height = 22;

  linhas.forEach((l, i) => {
    const n = P + i;
    const valores = [
      rotuloDaReferencia(l.mes),
      data(l.data),
      l.equipamento || "—",
      l.tipo,
      l.patrimonio || "",
      l.om,
      l.om_retirada || "",
      l.recibo_entrega || "",
      l.regional || "Sem regional",
      l.base,
      l.documento,
      ROTULO_PENDENTE[l.situacao],
      l.valor,
    ];
    valores.forEach((v, c) => {
      const x = ws.getCell(n, c + 1);
      x.value = v;
      x.font = fonte();
      x.border = { bottom: fino };
      x.alignment = { horizontal: ESQUERDA.has(c + 1) ? "left" : "center", vertical: "middle" };
      if (i % 2 === 1) x.fill = preenche(CINZA);
    });
    ws.getCell(n, 2).numFmt = "dd/mm/yyyy";
    for (const c of [5, 6, 7, 8]) ws.getCell(n, c).numFmt = "@";
    ws.getCell(n, 5).font = fonte({ bold: true });
    Object.assign(ws.getCell(n, 13), { numFmt: MOEDA, alignment: { horizontal: "right", vertical: "middle" } });
    ws.getCell(n, 11).font = fonte({ size: 9, color: { argb: TXT2 } });
  });
  ws.autoFilter = { from: { row: H, column: 1 }, to: { row: U, column: CAB.length } };

  /* ── O resumo ──────────────────────────────────────────────────────── */
  [2.5, 54, 14, 17, 11, 3, 30, 14, 17, 11, 2.5].forEach((w, i) => (rs.getColumn(i + 1).width = w));
  for (let n = 1; n <= 5; n++) for (let c = 1; c <= 11; c++) rs.getCell(n, c).fill = preenche(AZUL);
  [14, 26, 26, 22, 16].forEach((h, i) => (rs.getRow(i + 1).height = h));
  const logo = wb.addImage({ base64: LOGO_BRANCA_PNG, extension: "png" });
  rs.addImage(logo, { tl: { col: 1, row: 1 }, ext: { width: 129, height: 38 }, editAs: "oneCell" });
  rs.mergeCells("G2:J2");
  Object.assign(rs.getCell("G2"), {
    value: `Emitido por ${emitidoPor || "—"} · ${hoje}`,
    font: fonte({ size: 9, color: { argb: CLARO } }),
    alignment: { horizontal: "right", vertical: "middle" },
  });
  Object.assign(rs.getCell("B4"), { value: "Manutenções pendentes de faturamento", font: fonte({ bold: true, size: 18, color: { argb: "FFFFFFFF" } }) });
  rs.mergeCells("G4:J4");
  Object.assign(rs.getCell("G4"), {
    value: [cliente || "Todos os clientes", regional === null ? null : regional || "Sem regional"].filter(Boolean).join(" · "),
    font: fonte({ bold: true, size: 10, color: { argb: "FFFFFFFF" } }),
    alignment: { horizontal: "right", vertical: "middle" },
  });
  Object.assign(rs.getCell("B5"), { value: periodo.toUpperCase(), font: fonte({ bold: true, size: 9, color: { argb: AMARELO } }) });
  rs.getRow(6).height = 12;

  const M = "'Manutenções'";
  const VAL = `${M}!$M$${P}:$M$${U}`;
  const maior = r.porMes.reduce<(typeof r.porMes)[number] | null>((a, m) => (!a || m.valor > a.valor ? m : a), null);
  const cartoes: [number, string, ExcelJS.CellValue, string, string, boolean][] = [
    [2, "TOTAL PENDENTE", { formula: `SUM(${VAL})`, result: r.valor }, MOEDA, `${r.bms} boletins de medição`, true],
    [4, "MANUTENÇÕES", { formula: `COUNT(${VAL})`, result: r.oms }, "0", "OMs medidas e não faturadas", false],
    [7, "MÉDIA POR OM", { formula: `IF(D8=0,0,B8/D8)`, result: r.oms ? r.valor / r.oms : 0 }, MOEDA, "valor médio de cada OM", false],
    [9, "MÊS DE MAIOR PENDÊNCIA", maior?.rotulo ?? "—", "@", maior ? "" : "", false],
  ];
  for (const [c0, rotulo, valor, fmt, detalhe, forte] of cartoes) {
    for (const n of [7, 8, 9]) {
      for (const c of [c0, c0 + 1]) {
        const x = rs.getCell(n, c);
        x.fill = preenche(forte ? AZUL_F : "FFFFFFFF");
        x.border = { top: n === 7 ? fino : undefined, bottom: n === 9 ? fino : undefined, left: c === c0 ? fino : undefined, right: c === c0 + 1 ? fino : undefined };
      }
      rs.mergeCells(n, c0, n, c0 + 1);
      rs.getCell(n, c0).alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    }
    Object.assign(rs.getCell(7, c0), { value: rotulo, font: fonte({ bold: true, size: 8, color: { argb: forte ? AZUL : TXT3 } }) });
    Object.assign(rs.getCell(8, c0), { value: valor, numFmt: fmt, font: fonte({ bold: true, size: 18, color: { argb: forte ? AZUL : TXT } }) });
    Object.assign(rs.getCell(9, c0), { value: detalhe, font: fonte({ size: 9, color: { argb: TXT2 } }) });
  }
  if (maior) {
    Object.assign(rs.getCell(9, 9), { value: maior.valor, numFmt: MOEDA, font: fonte({ size: 9, color: { argb: TXT2 } }) });
  }
  rs.getRow(7).height = 18;
  rs.getRow(8).height = 30;
  rs.getRow(9).height = 18;

  /** Um bloco do resumo: título, cabeçalho, uma linha por chave, total. Devolve a linha seguinte. */
  function bloco(
    n0: number,
    c: number,
    numero: number,
    titulo: string,
    nomeDaChave: string,
    itens: { chave: string; oms: number; valor: number }[],
    faixa: string,
  ): number {
    Object.assign(rs.getCell(n0, c), { value: `${numero}  ${titulo}`, font: fonte({ bold: true, size: 12, color: { argb: AZUL } }) });
    for (let k = c; k < c + 4; k++) rs.getCell(n0, k).border = { bottom: { style: "medium", color: { argb: AZUL } } };
    rs.getRow(n0).height = 22;
    [nomeDaChave, "Manutenções", "Valor", "% do total"].forEach((t, i) => {
      Object.assign(rs.getCell(n0 + 1, c + i), {
        value: t,
        font: fonte({ bold: true, size: 9, color: { argb: TXT2 } }),
        fill: preenche(CINZA),
        alignment: { horizontal: i === 0 ? "left" : "right", vertical: "middle" },
      });
    });
    let n = n0 + 2;
    for (const it of itens) {
      const k = `${L(c)}${n}`;
      Object.assign(rs.getCell(n, c), { value: it.chave, font: fonte(), alignment: { horizontal: "left" } });
      Object.assign(rs.getCell(n, c + 1), { value: { formula: `COUNTIFS(${faixa},${k})`, result: it.oms }, font: fonte() });
      Object.assign(rs.getCell(n, c + 2), { value: { formula: `SUMIFS(${VAL},${faixa},${k})`, result: it.valor }, numFmt: MOEDA, font: fonte() });
      Object.assign(rs.getCell(n, c + 3), {
        value: { formula: `IF($B$8=0,0,${L(c + 2)}${n}/$B$8)`, result: r.valor ? it.valor / r.valor : 0 },
        numFmt: "0.0%",
        font: fonte({ color: { argb: TXT2 } }),
      });
      for (let i = 0; i < 4; i++) rs.getCell(n, c + i).border = { bottom: fino };
      n++;
    }
    const total = [
      "Total",
      { formula: `SUM(${L(c + 1)}${n0 + 2}:${L(c + 1)}${n - 1})`, result: itens.reduce((t, i) => t + i.oms, 0) },
      { formula: `SUM(${L(c + 2)}${n0 + 2}:${L(c + 2)}${n - 1})`, result: itens.reduce((t, i) => t + i.valor, 0) },
      { formula: `IF($B$8=0,0,${L(c + 2)}${n}/$B$8)`, result: 1 },
    ];
    total.forEach((v, i) => {
      const x = rs.getCell(n, c + i);
      x.value = v as ExcelJS.CellValue;
      x.font = fonte({ bold: true, color: { argb: AZUL } });
      x.border = { top: { style: "medium", color: { argb: AZUL } } };
      if (i === 2) x.numFmt = MOEDA;
      if (i === 3) x.numFmt = "0.0%";
    });
    return n + 1;
  }

  const coluna = (c: number) => `${M}!$${L(c)}$${P}:$${L(c)}$${U}`;
  const fimMes = bloco(11, 2, 1, "Resumo por mês", "Mês", r.porMes.map((m) => ({ chave: m.rotulo, oms: m.oms, valor: m.valor })), coluna(1));
  const fimRegional = bloco(
    11,
    7,
    2,
    "Por regional",
    "Regional",
    r.porRegional.map((x) => ({ chave: x.regional || "Sem regional", oms: x.oms, valor: x.valor })),
    coluna(9),
  );
  const bases = r.porRegional
    .flatMap((x) => x.bases)
    .sort((a, b) => b.valor - a.valor);
  const n3 = Math.max(fimMes, fimRegional) + 2;
  const fimBase = bloco(n3, 2, 3, "Por base", "Base", bases.map((b) => ({ chave: b.base, oms: b.oms, valor: b.valor })), coluna(10));
  const fimTipo = bloco(n3, 7, 4, "Por tipo de equipamento", "Tipo", r.porTipo.map((t) => ({ chave: t.tipo, oms: t.oms, valor: t.valor })), coluna(4));
  const n = Math.max(fimBase, fimTipo) + 1;
  Object.assign(rs.getCell(n, 2), {
    value:
      "OMs de boletins de medição fechados ou enviados ao cliente e ainda não faturados, na posição do dia da emissão. Os números desta aba são fórmulas sobre a aba Manutenções.",
    font: fonte({ size: 8, italic: true, color: { argb: TXT3 } }),
  });
  Object.assign(rs.getCell(n + 1, 2), {
    value: "Nova Opção 2008 Máquinas e Serviços Ltda",
    font: fonte({ size: 8, color: { argb: TXT3 } }),
  });

  // Sem área de impressão nem títulos a repetir: o ExcelJS escreve esses nomes
  // de um jeito que o Excel quis reparar na planilha da locação (ver
  // `limparParaOExcel` lá), e o "ajustar à largura" já basta.
  //
  // O ExcelJS (4.4) escreve o `sheetPr` fora da ordem quando a aba tem
  // "ajustar à página" e `outlinePr` — o Excel pede reparo. Ver a planilha
  // da locação, que já passou por isso.
  wb.eachSheet((s) => {
    delete (s.properties as { outlineProperties?: unknown }).outlineProperties;
  });

  const buffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  const nome = ["Manutenções pendentes de faturamento", cliente, regional, periodo]
    .filter(Boolean)
    .join(" - ")
    .replace(/[\\/:*?"<>|]/g, "-");
  return { buffer, nome };
}
