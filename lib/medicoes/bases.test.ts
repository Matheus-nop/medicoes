// Prova do cadastro de bases.

import { strictEqual as e, deepStrictEqual } from "node:assert/strict";
import { test } from "node:test";
import { acharBase, acharBaseEmQualquerCliente, acharFicha, baseDaColagem, copiaDaBase, basesDoCliente, basesParecidas, semelhancaDeNomes, dadosDoBoletimNovo, proximoDocumento, regionaisDosBoletins, regionalDoBoletim } from "./bases.ts";

const CLI = "AEGEA SANEAMENTO E PARTICIPAÇÕES S.A";

test("acha a base pela chave, não pela grafia", () => {
  const bases = [{ cliente: CLI, nome: "BELFORD ROXO BAIXADA I - OPERAÇÃO" }];
  e(acharBase(bases, "AEGEA SANEAMENTO E PARTICIPAÇÕES S.A.", "belford roxo baixada i operacao")?.nome, bases[0].nome);
  e(acharBase(bases, CLI, "BELFORD ROXO BAIXADA I - SERVIÇOS"), null);
  e(acharBase(bases, CLI, ""), null);
});

test("o próximo documento da base: o maior mais um, com dois dígitos", () => {
  const boletins = [
    { cliente: CLI, base: "NORTE - MÉIER", documento: "13" },
    { cliente: CLI, base: "Norte - Meier", documento: "14" },
    { cliente: CLI, base: "NORTE - MÉIER", documento: "BM-0007 - AGOSTO/2026" },
    { cliente: CLI, base: "SUL - GÁVEA", documento: "16" },
  ];
  e(proximoDocumento(boletins, CLI, "NORTE - MÉIER"), "15");
  e(proximoDocumento(boletins, CLI, "BASE NOVA"), "01");
  e(proximoDocumento([{ cliente: CLI, base: "X", documento: "8" }], CLI, "X"), "09");
});

test("o boletim novo: o cadastro manda, o último boletim completa, o modelo sai do cliente", () => {
  deepStrictEqual(
    dadosDoBoletimNovo(
      CLI,
      { responsavel: "Sra. Thaynã", email: "", telefone: null, local_obra: "Rua Oscar Soares, 1362" },
      { contato: "Fulano", email: "fiscal@cliente.com.br", telefone: "(21) 0000-0000", modelo: "acao" },
    ),
    {
      contato: "Sra. Thaynã",
      email: "fiscal@cliente.com.br",
      telefone: "(21) 0000-0000",
      local_obra: "Rua Oscar Soares, 1362",
      observacao: null,
      modelo: "acao",
    },
  );
  e(dadosDoBoletimNovo(CLI, null, null).modelo, "aguas");
  e(dadosDoBoletimNovo("RIO + SANEAMENTO BL3 S.A", { modelo: null }, null).modelo, "rio_mais");
});

test("a regional do boletim vem do cadastro, na ordem do controle", () => {
  const bases = [
    { cliente: CLI, nome: "PENHA - CAV NORTE", regional: "VCG" },
    { cliente: "AGUAS DO RIO 4 SPE S.A", nome: "BASE NORTE - MEIER", regional: "NORTE" },
    { cliente: CLI, nome: "SEM CADASTRO DE REGIONAL", regional: null },
  ];
  const boletins = [
    { cliente: CLI, base: "Penha - CAV Norte" },
    { cliente: CLI, base: "PENHA - CAV NORTE" },
    { cliente: "AGUAS DO RIO 4 SPE S.A.", base: "BASE NORTE - MEIER" },
    { cliente: CLI, base: "SEM CADASTRO DE REGIONAL" },
    { cliente: CLI, base: "BASE QUE NAO ESTA NO CADASTRO" },
  ];
  e(regionalDoBoletim(boletins[0], bases), "VCG");
  e(regionalDoBoletim(boletins[4], bases), "");
  deepStrictEqual(regionaisDosBoletins(boletins, bases, ["NORTE", "SUL", "VCG"]), [
    { regional: "NORTE", boletins: 1 },
    { regional: "VCG", boletins: 2 },
    { regional: "", boletins: 2 },
  ]);
});

test("a base se acha também pelos outros nomes dela (0017)", () => {
  const bases = [
    { cliente: "AGUAS DO RIO 1 SPE S.A", nome: "LESTE - MARICÁ", apelidos: ["BASE LESTE- MARICÁ"] },
    { cliente: "AGUAS DO RIO 1 SPE S.A", nome: "LESTE - ITABORAÍ", apelidos: [] },
    { cliente: "AGUAS DO RIO 4 SPE S.A", nome: "BASE NORTE - MEIER" },
  ];
  e(acharBase(bases, "AGUAS DO RIO 1 SPE S.A.", "Base Leste - Maricá")?.nome, "LESTE - MARICÁ");
  e(acharBase(bases, "AGUAS DO RIO 1 SPE S.A", "LESTE - MARICÁ")?.nome, "LESTE - MARICÁ");
  // O outro nome vale só para o cliente da base.
  e(acharBase(bases, "AGUAS DO RIO 4 SPE S.A", "BASE LESTE- MARICÁ"), null);
  deepStrictEqual(
    basesDoCliente(bases, "AGUAS DO RIO 1 SPE S.A.").map((b) => b.nome),
    ["LESTE - ITABORAÍ", "LESTE - MARICÁ"],
  );
});

test("o BASE da frente do Sisloc não abre base nova", () => {
  const bases = [
    { cliente: CLI, nome: "BASE SUL - ROCHA", regional: null },
    { cliente: CLI, nome: "SUL - ROCHA", regional: "SUL" },
    { cliente: CLI, nome: "COMUNIDADES - GÁVEA", regional: "COMUNIDADE" },
  ];
  e(acharBase(bases, CLI, "BASE SUL - ROCHA")?.regional, "SUL");
  e(acharBase(bases, CLI, "BASE COMUNIDADES- GÁVEA")?.nome, "COMUNIDADES - GÁVEA");
  e(acharBase(bases, CLI, "BASEADO"), null);
});

test("as bases parecidas: as palavras em comum mandam, o BASE da frente e os acentos não", () => {
  const bases = [
    { cliente: CLI, nome: "GRANDE DIÂMETRO - CENTRO SUL", apelidos: [] },
    { cliente: CLI, nome: "BASE GRANDE DIÂMETRO - RIO NORTE", apelidos: [] },
    { cliente: CLI, nome: "VCG - SÃO GONÇALO - BLOCO 1", apelidos: [] },
    { cliente: "OUTRO", nome: "GRANDE DIAMETRO - CENTRO SUL", apelidos: [] },
  ];
  const p = basesParecidas(bases, "BASE GRANDE DIAMETRO CENTRO SUL", CLI);
  e(p[0].nome, "GRANDE DIÂMETRO - CENTRO SUL");
  e(p[0].cliente, CLI); // no empate, o mesmo cliente vem antes
  e(p[1].cliente, "OUTRO");
  e(p.some((b) => b.nome.startsWith("VCG")), false);
  // o outro nome também conta
  const comApelido = [{ cliente: CLI, nome: "CENTRO SUL", apelidos: ["BASE BOTAFOGO - CAV"] }];
  e(basesParecidas(comApelido, "BASE GRANDE DIAMETRO BOTAFOGO - CAV")[0]?.nome, "CENTRO SUL");
  deepStrictEqual(basesParecidas(bases, "BASE"), []);
});

test("acha a base de outro cliente pelo nome, mas não chuta entre duas", () => {
  const bases = [
    { cliente: "AEGEA SANEAMENTO", nome: "VCG - SÃO GONÇALO - BLOCO 1", apelidos: [] },
    { cliente: "AEGEA SANEAMENTO", nome: "NORTE - MÉIER", apelidos: [] },
    { cliente: "RIO MAIS", nome: "NORTE - MEIER", apelidos: [] },
  ];
  e(acharBaseEmQualquerCliente(bases, "ÁGUAS DO RIO / AEGEA", "VCG - SAO GONCALO - BLOCO 1")?.cliente, "AEGEA SANEAMENTO");
  e(acharBaseEmQualquerCliente(bases, "ÁGUAS DO RIO / AEGEA", "NORTE - MEIER"), null);
  e(acharBaseEmQualquerCliente(bases, "RIO MAIS", "NORTE - MEIER")?.cliente, "RIO MAIS");
});

test("a ficha no grupo do cliente: a completa ganha, de qualquer nome de cliente ligado", () => {
  const grupo = (c: string) => (/AEGEA|AGUAS DO RIO|ÁGUAS DO RIO/i.test(c) ? "AEGEA" : c);
  const bases = [
    { id: 1, cliente: "ÁGUAS DO RIO / AEGEA", nome: "VCG - CAV - PENHA", apelidos: [], municipio: null, superintendencia: null, bloco: "BLOCO 4" },
    { id: 2, cliente: "AEGEA SANEAMENTO E PARTICIPACOES S.A", nome: "VCG - CAV - PENHA", apelidos: [], municipio: "PENHA", superintendencia: "VCG - CAV - PENHA", bloco: "BLOCO 4" },
    { id: 3, cliente: "AGUAS DO RIO 4 SPE S.A", nome: "BASE GRANDE DIÂMETRO - RIO NORTE", apelidos: [], municipio: "VILA KOSMOS", superintendencia: "X", bloco: "BLOCO 4", coordenador: "CAMILA" },
    { id: 4, cliente: "ÁGUAS DO RIO / AEGEA", nome: "BASE GRANDE DIÂMETRO - RIO NORTE", apelidos: [], municipio: "VILA KOSMOS", superintendencia: "X", bloco: "BLOCO 1" },
    { id: 5, cliente: "RIO + SANEAMENTO BL3 S.A", nome: "VCG - CAV - PENHA", apelidos: [], municipio: "OUTRA", superintendencia: "OUTRA", bloco: "BLOCO 3" },
    { id: 6, cliente: "AEGEA SANEAMENTO E PARTICIPACOES S.A", nome: "VCG - PROJETO RECUPERAÇÃO DE CORTADOS - NORTE", apelidos: ["VCG - PROJETO RECUPERAÇÃO DE CORTADOS - BONSUCESSO"], municipio: "BONSUCESSO", superintendencia: "S", bloco: "BLOCO 4" },
  ];
  // a medição é do ÁGUAS DO RIO / AEGEA, mas a ficha completa é a do Sisloc
  e(acharFicha(bases, "ÁGUAS DO RIO / AEGEA", "VCG - CAV - PENHA", grupo)?.id, 2);
  // a Rio+ não é do grupo
  e(acharFicha(bases, "RIO + SANEAMENTO BL3 S.A", "VCG - CAV - PENHA", grupo)?.id, 5);
  // duas completas: a do mesmo nome de cliente; o "BASE" e o acento não contam
  e(acharFicha(bases, "ÁGUAS DO RIO / AEGEA", "BASE GRANDE DIAMETRO - RIO NORTE", grupo)?.id, 4);
  // do BM, cujo cliente é o do Sisloc, a dele
  e(acharFicha(bases, "AGUAS DO RIO 4 SPE S.A", "BASE GRANDE DIAMETRO - RIO NORTE", grupo)?.id, 3);
  // pelo outro nome
  e(acharFicha(bases, "ÁGUAS DO RIO / AEGEA", "VCG - PROJETO RECUPERAÇÃO DE CORTADOS - BONSUCESSO", grupo)?.id, 6);
  e(acharFicha(bases, "ÁGUAS DO RIO / AEGEA", "NÃO EXISTE", grupo), null);
});

test("a semelhança dos nomes: as palavras em comum, sem BASE, BLOCO e acento", () => {
  e(semelhancaDeNomes("VCG - PROJETO RECUPERAÇÃO DE CORTADOS - BONSUCESSO", "VCG - PROJETO RECUPERAÇÃO DE CORTADOS - NORTE"), 0.8);
  e(semelhancaDeNomes("BASE GRANDE DIAMETRO - RIO NORTE", "GRANDE DIÂMETRO - RIO NORTE"), 1);
  // o número do bloco conta: diferencia uma base da outra
  e(semelhancaDeNomes("BASE GRANDE DIAMETRO - RIO NORTE", "GRANDE DIÂMETRO - RIO NORTE - BLOCO 4"), 0.8);
  e(semelhancaDeNomes("VCG - CAV - PENHA", "GRANDE DIÂMETRO - CENTRO SUL"), 0);
});

// O grupo do Águas do Rio / AEGEA, como o vínculo (0012) o monta.
const AR4 = "AGUAS DO RIO 4 SPE S.A";
const grupo = (c: string) => (/AGUAS DO RIO|AEGEA/i.test(c.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) ? "AGUAS" : c);
const cadastroDoGrupo = [
  { id: 1, cliente: AR4, nome: "GRANDE DIÂMETRO - VILA KOSMOS", regional: "VILA KOSMOS", apelidos: [], responsavel: "DANILO", email: null, telefone: null, local_obra: "RUA ALECRIM, 1085", observacao: null, modelo: "aguas" as const },
  { id: 2, cliente: AR4, nome: "NORTE - VILA KOSMOS", regional: "VILA KOSMOS", apelidos: [], responsavel: null, email: null, telefone: null, local_obra: null, observacao: null, modelo: "aguas" as const },
  { id: 3, cliente: CLI, nome: "LESTE - INTERIOR", regional: "INTERIOR", apelidos: [], responsavel: "MARCOS", email: null, telefone: null, local_obra: null, observacao: null, modelo: "aguas" as const },
];

test("a colagem acha a base com o nome no plural e as palavras em outra ordem", () => {
  const a = baseDaColagem(cadastroDoGrupo, AR4, "GRANDES DIÂMETROS - VILA KOSMOS", grupo);
  e(a.base?.id, 1);
  e(a.como, "parecida");
  // "INTERIOR LESTE" no Sisloc, no outro nome de cliente do grupo
  const b = baseDaColagem(cadastroDoGrupo, AR4, "BASE INTERIOR LESTE", grupo);
  e(b.base?.id, 3);
  e(b.como, "parecida");
});

test("a colagem acha a base de outro nome de cliente do grupo pelo nome", () => {
  const r = baseDaColagem(cadastroDoGrupo, "AEGEA SANEAMENTO E PARTICIPACOES S.A.", "BASE GRANDE DIAMETRO - VILA KOSMOS", grupo);
  e(r.base?.id, 1);
  e(r.como, "grupo");
  // fora do grupo, não
  e(baseDaColagem(cadastroDoGrupo, "RIO+ SANEAMENTO", "GRANDE DIAMETRO - VILA KOSMOS", grupo).base, null);
});

test("a base que a colagem abriu sozinha, sem regional, perde para a do grupo", () => {
  const comAberta = [
    ...cadastroDoGrupo,
    { id: 9, cliente: CLI, nome: "GRANDE DIAMETRO - VILA KOSMOS", regional: null, apelidos: [], responsavel: null, email: null, telefone: null, local_obra: null, observacao: null, modelo: null },
  ];
  const r = baseDaColagem(comAberta, CLI, "GRANDE DIAMETRO - VILA KOSMOS", grupo);
  e(r.base?.id, 1);
  e(r.como, "grupo");
});

test("a base em branco que a colagem abriu com o nome do Sisloc perde para a parecida com regional", () => {
  const comAberta = [
    ...cadastroDoGrupo,
    { id: 10, cliente: AR4, nome: "GRANDES DIÂMETROS VILA KOSMOS", regional: null, apelidos: [], responsavel: null, email: null, telefone: null, local_obra: null, observacao: null, modelo: null },
  ];
  const r = baseDaColagem(comAberta, AR4, "GRANDES DIÂMETROS VILA KOSMOS", grupo);
  e(r.base?.id, 1);
  e(r.como, "parecida");
  // sem a parecida, fica a que existe
  e(baseDaColagem(comAberta.filter((b) => b.id !== 1), AR4, "GRANDES DIÂMETROS VILA KOSMOS", grupo).base?.id, 10);
});

test("nome que não lembra nenhuma não chuta, e as parecidas vêm para escolher", () => {
  const r = baseDaColagem(cadastroDoGrupo, AR4, "VILA KOSMOS - OPERAÇÃO NOVA", grupo);
  e(r.base, null);
  deepStrictEqual(r.parecidas.map((b) => b.id).sort(), [1, 2]);
  // duas igualmente parecidas: não escolhe sozinha
  e(baseDaColagem(cadastroDoGrupo, AR4, "KOSMOS VILA", grupo).base, null);
});

test("a cópia da base para o cliente do Sisloc leva a regional e guarda o nome do Sisloc", () => {
  const c = copiaDaBase(cadastroDoGrupo[0], CLI, "GRANDES DIÂMETROS - VILA KOSMOS");
  e(c.cliente, CLI);
  e(c.nome, "GRANDE DIÂMETRO - VILA KOSMOS");
  e(c.regional, "VILA KOSMOS");
  e(c.responsavel, "DANILO");
  deepStrictEqual(c.apelidos, ["GRANDES DIÂMETROS - VILA KOSMOS"]);
  deepStrictEqual(copiaDaBase(cadastroDoGrupo[0], CLI, "GRANDE DIAMETRO - VILA KOSMOS").apelidos, []);
});
