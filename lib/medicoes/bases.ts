// O cadastro de bases: os dados que se repetem todo mês no papel de cada base
// — responsável, e-mail, telefone, local da obra, observação, modelo — e o
// próximo Documento Nº. O boletim novo nasce com eles.

import { chaveDoDestino, modeloDoCliente, type ModeloDoPapel } from "./medicoes.ts";

export interface Base {
  id: number;
  cliente: string;
  nome: string;
  responsavel: string | null;
  email: string | null;
  telefone: string | null;
  local_obra: string | null;
  observacao: string | null;
  modelo: ModeloDoPapel | null;
  /** A regional do controle onde a base fica — Norte, VCG… (0015). */
  regional?: string | null;
  /** Os outros nomes com que a base aparece na colagem do Sisloc (0017). */
  apelidos?: string[] | null;
  /** O que a planilha da AEGEA pede de cada linha da medição de locação (0023). */
  projeto?: string | null;
  municipio?: string | null;
  superintendencia?: string | null;
  bloco?: string | null;
  /** O coordenador da AEGEA na base: gente de fora, texto. */
  coordenador?: string | null;
  coordenador_contato?: string | null;
  atualizado_em?: string;
}

/**
 * As regionais dos boletins, na ordem das regiões do controle, com quantos
 * boletins cada uma tem. O boletim cuja base não tem regional no cadastro
 * conta em "" (sem regional), que vem por último.
 */
export function regionaisDosBoletins(
  boletins: { cliente: string; base: string | null }[],
  bases: Pick<Base, "cliente" | "nome" | "regional">[],
  ordem: string[] = [],
): { regional: string; boletins: number }[] {
  const conta = new Map<string, number>();
  for (const b of boletins) {
    const r = regionalDoBoletim(b, bases);
    conta.set(r, (conta.get(r) ?? 0) + 1);
  }
  const posicao = (r: string) => {
    const i = ordem.findIndex((o) => o.toUpperCase() === r.toUpperCase());
    return r === "" ? 1e6 : i < 0 ? 1e5 : i;
  };
  return [...conta.entries()]
    .sort((a, b) => posicao(a[0]) - posicao(b[0]) || a[0].localeCompare(b[0]))
    .map(([regional, n]) => ({ regional, boletins: n }));
}

/** A regional do boletim, pela base dele no cadastro. "" quando não tem. */
export function regionalDoBoletim(
  b: { cliente: string; base: string | null },
  bases: Pick<Base, "cliente" | "nome" | "regional">[],
): string {
  return acharBase(bases, b.cliente, b.base)?.regional?.trim() ?? "";
}

/**
 * A base do cadastro para este cliente e base — pela chave, não pela grafia,
 * e pelo nome ou por qualquer um dos outros nomes dela ("BASE LESTE- MARICÁ"
 * acha a "LESTE - MARICÁ" depois que alguém disse que são a mesma).
 */
export function acharBase<T extends Pick<Base, "cliente" | "nome"> & { apelidos?: string[] | null }>(
  bases: T[],
  cliente: string,
  base: string | null | undefined,
): T | null {
  if (!base?.trim()) return null;
  return (indiceDasBases(bases).get(chaveDaBase(cliente, base)) as T | undefined) ?? null;
}

/**
 * A chave com que a base se acha: a do nome, sem o "BASE" da frente — o Sisloc
 * escreve "BASE SUL - ROCHA" para a "SUL - ROCHA" do cadastro, e por esse
 * "BASE" a colagem abria uma base nova, sem regional e com Nº 01.
 */
export function chaveDaBase(cliente: string, base: string): string {
  const [c, b] = chaveDoDestino(cliente, base).split("|");
  return `${c}|${b.replace(/^BASE /, "")}`;
}

// O índice do cadastro pela chave do nome e dos outros nomes, montado uma vez
// por lista. Sem ele, cada boletim percorria o cadastro inteiro normalizando
// cada nome — e a tela inicial faz isso centenas de vezes a cada clique.
const indices = new WeakMap<object, Map<string, unknown>>();
function indiceDasBases<T extends Pick<Base, "cliente" | "nome"> & { apelidos?: string[] | null }>(
  bases: T[],
): Map<string, T> {
  let mapa = indices.get(bases) as Map<string, T> | undefined;
  if (!mapa) {
    mapa = new Map<string, T>();
    // O nome manda sobre o apelido: primeiro os nomes, depois os outros nomes.
    // Entre duas bases com a mesma chave ("BASE SUL - ROCHA" aberta pela
    // colagem e a "SUL - ROCHA" do cadastro), vale a que tem regional.
    const ordem = [...bases].sort(
      (a, b) => Number(Boolean((b as { regional?: string | null }).regional)) - Number(Boolean((a as { regional?: string | null }).regional)),
    );
    for (const b of ordem) {
      const k = chaveDaBase(b.cliente, b.nome);
      if (!mapa.has(k)) mapa.set(k, b);
    }
    for (const b of ordem)
      for (const a of b.apelidos ?? []) {
        const k = chaveDaBase(b.cliente, a);
        if (!mapa.has(k)) mapa.set(k, b);
      }
    indices.set(bases, mapa);
  }
  return mapa;
}

/** As bases do cadastro de um cliente, em ordem — a lista para escolher a base certa. */
export function basesDoCliente<T extends Pick<Base, "cliente" | "nome">>(bases: T[], cliente: string): T[] {
  const k = chaveDoDestino(cliente, "");
  return bases
    .filter((b) => chaveDoDestino(b.cliente, "") === k)
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

/**
 * O próximo Documento Nº da base: o maior número que ela já usou, mais um,
 * com dois dígitos ("08" → "09"). Base sem boletim começa em "01". Documento
 * que não é número (o "BM-0007 - AGOSTO/2026" da casa) não conta.
 */
export function proximoDocumento(
  boletins: { cliente: string; base: string | null; documento: string | null }[],
  cliente: string,
  base: string | null | undefined,
): string {
  const alvo = chaveDoDestino(cliente, base);
  const usados = boletins
    .filter((b) => chaveDoDestino(b.cliente, b.base) === alvo)
    .map((b) => (b.documento ?? "").trim())
    .filter((d) => /^\d{1,4}$/.test(d))
    .map(Number);
  const proximo = (usados.length ? Math.max(...usados) : 0) + 1;
  return String(proximo).padStart(2, "0");
}

export interface DadosDaBase {
  contato: string | null;
  email: string | null;
  telefone: string | null;
  local_obra: string | null;
  observacao: string | null;
  modelo: ModeloDoPapel;
}

/**
 * Os dados do boletim novo: o cadastro da base manda; no que ele não diz, vale
 * o último boletim da mesma base; e o modelo, na falta dos dois, sai do nome
 * do cliente.
 */
export function dadosDoBoletimNovo(
  cliente: string,
  base: Partial<Base> | null,
  anterior: Partial<DadosDaBase> | null,
): DadosDaBase {
  const um = <T>(a: T | null | undefined, b: T | null | undefined) =>
    (typeof a === "string" ? a.trim() || null : a) ?? (typeof b === "string" ? b.trim() || null : b) ?? null;
  return {
    contato: um(base?.responsavel, anterior?.contato),
    email: um(base?.email, anterior?.email),
    telefone: um(base?.telefone, anterior?.telefone),
    local_obra: um(base?.local_obra, anterior?.local_obra),
    observacao: um(base?.observacao, anterior?.observacao),
    modelo: base?.modelo ?? anterior?.modelo ?? modeloDoCliente(cliente),
  };
}

// As palavras que não dizem qual é a base: "BASE GRANDE DIÂMETRO - RIO NORTE"
// e "GRANDE DIAMETRO RIO NORTE" são a mesma.
const PALAVRAS_VAZIAS = new Set(["BASE", "BLOCO", "DE", "DO", "DA", "DOS", "DAS", "E"]);
// O plural não muda a base: o Sisloc escreve "GRANDES DIÂMETROS - VILA KOSMOS"
// para a "GRANDE DIÂMETRO - VILA KOSMOS" do cadastro. Tira o S do fim das
// palavras de mais de três letras (nos dois lados, então "KOSMOS" e "KOSMO"
// também se acham).
const singular = (p: string) => (p.length > 3 && p.endsWith("S") ? p.slice(0, -1) : p);
const palavrasDaBase = (nome: string) =>
  new Set(
    chaveDoDestino("", nome)
      .slice(1)
      .split(" ")
      .filter((p) => p && !PALAVRAS_VAZIAS.has(p))
      .map(singular),
  );

/** Quanto dois nomes de base se parecem: a parte das palavras em comum (0 a 1), sem BASE, BLOCO e acento. */
export function semelhancaDeNomes(a: string, b: string): number {
  const x = palavrasDaBase(a);
  const y = palavrasDaBase(b);
  if (x.size === 0 || y.size === 0) return 0;
  return [...x].filter((p) => y.has(p)).length / Math.max(x.size, y.size);
}

/**
 * As bases do cadastro mais parecidas com um nome que não bateu — para a
 * pessoa escolher em vez de abrir uma base nova. A nota é a parte das
 * palavras em comum (pelo nome e pelos outros nomes), e a base do mesmo
 * cliente vem antes no empate. Só entra quem tem ao menos uma palavra em
 * comum; as `max` primeiras.
 */
export function basesParecidas<T extends Pick<Base, "cliente" | "nome"> & { apelidos?: string[] | null }>(
  bases: T[],
  nome: string,
  cliente = "",
  max = 6,
  /** O grupo do cliente (o vínculo): as do mesmo grupo vêm antes no empate. */
  grupoDe: (cliente: string) => string = (c) => chaveDoDestino(c, ""),
): T[] {
  const alvo = palavrasDaBase(nome);
  if (alvo.size === 0) return [];
  const doCliente = grupoDe(cliente);
  const nota = (b: T) =>
    Math.max(
      ...[b.nome, ...(b.apelidos ?? [])].map((n) => {
        const p = palavrasDaBase(n);
        const comum = [...p].filter((x) => alvo.has(x)).length;
        return comum / Math.max(alvo.size, p.size);
      }),
    );
  return bases
    .map((b) => ({ b, n: nota(b), mesmo: cliente && grupoDe(b.cliente) === doCliente ? 1 : 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.mesmo - a.mesmo || a.b.nome.localeCompare(b.b.nome))
    .slice(0, max)
    .map((x) => x.b);
}

/**
 * A base pelo nome, em qualquer cliente: a do cliente dado manda; senão, a
 * única do cadastro com esse nome (ou outro nome). O cadastro guarda a base
 * com o nome do cliente do Sisloc ("AEGEA SANEAMENTO…"), e a medição de
 * locação é do cliente do controle ("ÁGUAS DO RIO / AEGEA"). Com duas de
 * clientes diferentes, não chuta.
 */
export function acharBaseEmQualquerCliente<T extends Pick<Base, "cliente" | "nome"> & { apelidos?: string[] | null }>(
  bases: T[],
  cliente: string,
  nome: string | null | undefined,
): T | null {
  if (!nome?.trim()) return null;
  const doCliente = acharBase(bases, cliente, nome);
  if (doCliente) return doCliente;
  const k = chaveDaBase("", nome);
  const todas = bases.filter((b) => [b.nome, ...(b.apelidos ?? [])].some((n) => chaveDaBase("", n) === k));
  return todas.length === 1 ? todas[0] : null;
}

/** A ficha tem o que a planilha da AEGEA pede de cada linha: município, superintendência e bloco. */
export function fichaCompleta(b: { municipio?: string | null; superintendencia?: string | null; bloco?: string | null } | null | undefined): boolean {
  return !!(b?.municipio?.trim() && b?.superintendencia?.trim() && b?.bloco?.trim());
}

/**
 * A ficha de uma base dentro do GRUPO do cliente — os nomes de cliente ligados
 * pelo vínculo (0012): "AEGEA SANEAMENTO…", "AGUAS DO RIO 1 SPE…" e "ÁGUAS DO
 * RIO / AEGEA" são o mesmo cliente, e a mesma base pode ter ficha em mais de
 * um deles. Acha pelo nome ou pelos outros nomes, sem o "BASE" da frente, e,
 * entre várias, fica com a COMPLETA; depois a do mesmo nome de cliente, a com
 * coordenador e a mais antiga. Fora do grupo, só a única do cadastro com o
 * nome (`acharBaseEmQualquerCliente`).
 */
export function acharFicha<
  T extends Pick<Base, "id" | "cliente" | "nome"> & {
    apelidos?: string[] | null;
    municipio?: string | null;
    superintendencia?: string | null;
    bloco?: string | null;
    coordenador?: string | null;
  },
>(bases: T[], cliente: string, nome: string | null | undefined, grupoDe: (cliente: string) => string): T | null {
  if (!nome?.trim()) return null;
  const k = chaveDaBase("", nome);
  const g = grupoDe(cliente);
  const doCliente = chaveDoDestino(cliente, "");
  const candidatas = bases.filter(
    (b) => grupoDe(b.cliente) === g && [b.nome, ...(b.apelidos ?? [])].some((n) => chaveDaBase("", n) === k),
  );
  if (candidatas.length === 0) return acharBaseEmQualquerCliente(bases, cliente, nome);
  const nota = (b: T) => [fichaCompleta(b) ? 1 : 0, chaveDoDestino(b.cliente, "") === doCliente ? 1 : 0, b.coordenador ? 1 : 0];
  return candidatas.sort((a, b) => {
    const [x, y] = [nota(a), nota(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || a.id - b.id;
  })[0];
}

/** Como a colagem achou a base do cadastro. */
export type ComoAchouABase = "nome" | "grupo" | "parecida";

/**
 * A base do cadastro para um grupo da colagem do Sisloc. Em ordem:
 *
 * - **nome**: a do mesmo cliente com esse nome ou outro nome (`acharBase`);
 * - **grupo**: a de outro nome de cliente do mesmo grupo (o vínculo) com esse
 *   nome — o Sisloc põe a mesma base ora no "AGUAS DO RIO 4 SPE", ora no
 *   "AEGEA SANEAMENTO…", e o cadastro só tinha um;
 * - **parecida**: no grupo, a única com o nome quase igual (três quartos das
 *   palavras, sem plural nem ordem: "INTERIOR LESTE" é a "LESTE - INTERIOR").
 *   A tela pede para conferir — é escolha do sistema, não da pessoa.
 *
 * Sem nenhuma, `parecidas` traz as do grupo que lembram o nome, para a pessoa
 * escolher em vez de abrir uma base nova. A base do próprio cliente sem
 * regional (a que a colagem abriu sozinha) perde para a do grupo que tem.
 */
export function baseDaColagem<T extends Pick<Base, "cliente" | "nome"> & { apelidos?: string[] | null; regional?: string | null; id?: number }>(
  bases: T[],
  cliente: string,
  nome: string | null | undefined,
  grupoDe: (cliente: string) => string = (c) => chaveDoDestino(c, ""),
): { base: T | null; como: ComoAchouABase | null; parecidas: T[] } {
  if (!nome?.trim()) return { base: null, como: null, parecidas: [] };
  const g = grupoDe(cliente);
  const doGrupo = bases.filter((b) => grupoDe(b.cliente) === g);
  const temRegional = (b: T) => Boolean(b.regional?.trim());
  const k = chaveDaBase("", nome);
  const peloNome = doGrupo
    .filter((b) => [b.nome, ...(b.apelidos ?? [])].some((n) => chaveDaBase("", n) === k))
    .sort((a, b) => Number(temRegional(b)) - Number(temRegional(a)) || (a.id ?? 0) - (b.id ?? 0));

  const doCliente = acharBase(bases, cliente, nome);
  if (doCliente && temRegional(doCliente)) return { base: doCliente, como: "nome", parecidas: [] };
  const comRegional = peloNome.filter(temRegional);
  if (comRegional.length) {
    const b = comRegional[0];
    const como = chaveDoDestino(b.cliente, "") === chaveDoDestino(cliente, "") ? "nome" : "grupo";
    return { base: b, como, parecidas: [] };
  }

  // A parecida, entre as que não têm este nome — a base sem regional com o
  // nome do Sisloc é justamente a que a colagem abriu por não achar a certa.
  const nota = (b: T) => Math.max(...[b.nome, ...(b.apelidos ?? [])].map((n) => semelhancaDeNomes(nome, n)));
  const outras = doGrupo.filter((b) => !peloNome.includes(b) && b !== doCliente);
  const parecidas = basesParecidas(outras, nome, cliente, 4, grupoDe).filter((b) => nota(b) >= 0.5);
  const [primeira, segunda] = parecidas;
  if (primeira && nota(primeira) >= 0.75 && (!segunda || nota(segunda) < nota(primeira))) {
    return { base: primeira, como: "parecida", parecidas };
  }
  // Nada melhor: a do próprio cliente (ou do grupo) com este nome, mesmo sem regional.
  if (doCliente) return { base: doCliente, como: "nome", parecidas };
  if (peloNome.length) return { base: peloNome[0], como: "grupo", parecidas };
  return { base: null, como: null, parecidas };
}

/**
 * A ficha da base para o cliente do Sisloc, quando a escolhida é de outro nome
 * de cliente do grupo: os mesmos dados — regional, responsável, local da obra,
 * os campos da AEGEA —, com o nome do Sisloc entre os outros nomes. É o que
 * faz o boletim achar a regional (e entrar no controle) sem que ninguém
 * preencha de novo o que o cadastro já sabia.
 */
export function copiaDaBase(
  b: Base,
  cliente: string,
  nomeDoSisloc: string | null | undefined,
): Omit<Base, "id" | "atualizado_em"> {
  const outros = [...(b.apelidos ?? [])];
  const s = nomeDoSisloc?.trim();
  if (s && ![b.nome, ...outros].some((n) => chaveDaBase("", n) === chaveDaBase("", s))) outros.push(s);
  return {
    cliente,
    nome: b.nome,
    responsavel: b.responsavel,
    email: b.email,
    telefone: b.telefone,
    local_obra: b.local_obra,
    observacao: b.observacao,
    modelo: b.modelo,
    regional: b.regional ?? null,
    apelidos: outros,
    projeto: b.projeto ?? null,
    municipio: b.municipio ?? null,
    superintendencia: b.superintendencia ?? null,
    bloco: b.bloco ?? null,
    coordenador: b.coordenador ?? null,
    coordenador_contato: b.coordenador_contato ?? null,
  };
}
