# Medições e Contratos — Grupo Nova Opção

O app do time de faturamento, orçamento, financeiro e diretoria: boletins de
medição, contratos, painéis e relatórios num lugar só. Nasceu dentro do
Gestão de Estoque (Fase 10 de lá) e saiu para não pesar o app do galpão.
Escala real: dezenas de boletins por mês, meia dúzia de clientes grandes.
Não otimize para escala maior.

## Stack
Next.js App Router · TypeScript · Supabase (Postgres, Auth) · Tailwind · Vercel

## Onde mora
- **O mesmo projeto Supabase** do Roteiros e do Estoque, no schema **`medicoes`**.
  `public` é do Roteiros, `estoque` é do Estoque. Não se cria tabela fora de
  `medicoes`, e não se escreve no schema dos outros.
- O login é o mesmo `auth.users` dos três apps. A sessão é dividida com o
  Estoque (cookie no domínio pai, `NEXT_PUBLIC_COOKIE_DOMAIN`); o Roteiros
  guarda a dele em localStorage, e lá se entra de novo.
- O que se lê dos outros apps passa por função `security definer` curta, que
  devolve só as colunas que o boletim usa e só a usuário ativo daqui. Nunca
  por grant direto na tabela deles.

## Regras invioláveis
- Situação de boletim **não é coluna**: é o último andamento. Total, custo,
  margem, período e data de emissão saem de view. Número novo é view.
- Andamento é append-only. Não existe policy de update nem de delete.
- Uma OM entra em **um** boletim só (`unique (om)`).
- Boletim fechado não muda: a RLS só deixa mexer em OM de boletim aberto.
- O valor cobrado é o **Vl. orçamento** do Sisloc. Custo nunca vira preço.
- Custo e margem **não vão no papel** do cliente.
- Nome de quem usa o sistema nunca é texto livre: FK para `auth.users`.
  (Contato do cliente é texto: é gente de fora, sem login.)
- RLS ativa em todas as tabelas. Política nova exige teste que prove o bloqueio.
- Migração roda duas vezes sem quebrar e **sem `do $$` comprido**: ela é colada
  à mão no SQL Editor, e metade de um dollar quote engole o resto do arquivo.
  `text` com `check` em vez de `create type`.
- Português nos campos, tabelas e UI.

## Papéis (`medicoes.perfis`)
- **diretoria**: lança tudo, reabre boletim, dá e tira acesso.
- **orcamento**: o boletim de manutenção e o cadastro de bases.
- **faturamento**: o boletim, o cadastro de bases e o controle (`/controle/lancar`).
- **financeiro**: o recebimento (`/controle/receber`).
- O contrato (`/contratos`) é do **faturamento** e da diretoria; apagar
  contrato ou aditivo é só da diretoria.
Ler, todo mundo lê. Cada time lança o que é seu (`0011`, policies
**restritivas** que se somam às de antes); a regra mora também em
`QUEM_LANCA` (`lib/medicoes/papeis.ts`), que só decide se a tela mostra o
botão ou o `SoLeitura` com quem lança. Mudou um, muda o outro.

Quem é criado por aqui nasce **sem acesso** no Roteiros e no Estoque: os
gatilhos de lá dão PCM e operador a qualquer conta nova, e a tela de usuários
desfaz isso logo depois de criar.

## Vocabulário do domínio
- **boletim** (BM): as OMs cobradas de um cliente **numa base**, com valor, que
  vão para o cliente aprovar e depois para o faturamento. Documento Nº
  `BM-0001 - AGOSTO/2026`. O papel é o modelo da **Ação** Serviços e Máquinas.
- **base**: a fiscalização do cliente que confere o boletim — o "Nome local de
  entrega" do Sisloc.
- **OM**: a ordem de manutenção do Sisloc. Três momentos, três números, com
  os nomes do papel: **PROPOSTA** é a OM principal do Sisloc — a corretiva,
  a que vem na colagem e se cobra (`om`, a que não entra em dois boletins);
  **Nº OM** é a OM de entrada (`om_retirada`); **OM ENTREGA** é a de retorno
  (`recibo_entrega`), que a colagem não traz e o time digita. No cartão da
  OM a proposta fica fixa no topo, e embaixo o Nº OM e a OM entrega. O papel
  de agosto chamava a entrada de RECIBO RETIRADA e a principal de Nº OM; o de
  setembro passou a chamar a principal de PROPOSTA e a entrada de Nº OM — a
  importação de setembro guardou as duas trocadas, e
  `destrocar-proposta-setembro.sql` acerta. Quando a linha se cobra por um comprovante de
  substituição, devolução ou manutenção no local, o "Nº OM" é o número dele,
  com traço ("1170-01") — a `0014` aceita os dois formatos (`omValida`).
  A colagem do Sisloc continua só com a OM numérica.
- **modelo**: o papel que o cliente recebe. `aguas` é o "Águas do Rio padrão
  2026" (0008): a base no topo e as colunas Nº OM, PROPOSTA e OM ENTREGA,
  como o papel do cliente desde setembro/2026 — as mesmas no TESTE 2. Na
  Rio+ a coluna da OM principal também se chama PROPOSTA. `rio_mais` é
  o da Rio+ Saneamento — a base no topo, sem recibos e com o STATUS
  (PENDENTE/FATURADO) de cada OM. Os dois moram em `papel-2026.tsx`. `acao` é o
  TESTE 2, o anterior, para o que já saiu nele. Nasce do nome do cliente e se
  troca no boletim.
- **OM faturada**: a Rio+ fatura OM por OM (`om_faturadas`, 0004). Só com o
  boletim fechado ou enviado; o boletim inteiro faturado conta todas.
- **medido**: o que saiu num boletim fechado. **saldo**: medido e não faturado.
- **pendentes de faturamento** (`/pendentes`): o medido que ainda não virou
  nota — as OMs de BM **fechado** ou **enviado** que não foram marcadas como
  faturadas (uma a uma ou com o BM inteiro). Nada se digita: sai da situação
  dos boletins, e por isso só fica certo se o time andar o BM na hora (o
  passo a passo do time é o documento "Processo de medição de manutenção").
  Recorte por cliente (pelo vínculo), regional e período (`?cliente=&regional=&de=&ate=`);
  por mês, por base, por tipo de equipamento (`tipoDoEquipamento`, do nome
  do Sisloc) e por situação; o BM fechado há mais de 10 dias aparece em
  aviso (fecha até o dia 5, envia até o dia 10). Sai no papel da casa
  (`/pendentes/folha`) e em planilha (`/pendentes/planilha`: Resumo com
  fórmulas sobre a aba Manutenções, uma linha por OM). A conta é de
  `lib/medicoes/pendentes.ts`.
- **Dois lançamentos, dois times.** "Lançar medições de manutenção" (`/`) é do
  **orçamento**: o boletim, OM por OM, colado do Sisloc. "Lançar medições"
  (`/controle/lancar`) é do **faturamento**: o controle por região, conforme o
  faturamento anda, e é o que o painel mostra. Até dezembro/2026 um não
  alimentava o outro; do **mês de início** de cada cliente em diante
  (`controle_manutencao_inicio`, janeiro/2027 para todos), a **manutenção do
  controle vem dos boletins** (0029) e só locação e indenização se digitam.
- **manutenção dos boletins** (0029, `manutencao_dos_boletins`, por dentro de
  `controle_atual` — o painel, o contrato e o recebimento veem sem mudar):
  **medido** = as OMs dos BMs fechados, enviados ou faturados, no período do
  mês de referência do BM; **faturado** = cada OM na data da nota (a de
  "Marcar faturada", ou o dia em que o BM foi marcado faturado), no período do
  **mês anterior ao da nota** — a nota de fevereiro é a aba FEV, a medição de
  janeiro (`periodoDaNota`). Só conta a nota que cai em período do início em
  diante: a regularização dos BMs antigos tem de acabar antes (a marcada
  depois conta de novo o que dezembro digitou). A região é a regional da base
  no cadastro, pela chave; sem regional, a região com o nome da base. O BM que
  não acha região fica de fora e aparece no lançamento do mês
  (`boletins_no_controle`). Manutenção digitada do início em diante a view
  ignora e a policy restritiva recusa. O início muda pelo SQL Editor.
- **arquivo por cliente** (`/clientes`): a ficha de cada cliente, com a
  manutenção (boletins por base, cada um com o seu papel) e o faturamento (as
  bases e os meses do controle, cada um com o seu relatório), e o extrato de
  manutenção do cliente (`/clientes/extrato`, por mês e por base). Tudo na tela ou em
  PDF — planilha não, que é dela que a casa está saindo. O nome do boletim vem do Sisloc e o do
  controle é digitado: quando não batem, são duas fichas — de propósito — até
  alguém **juntar** os nomes na ficha ("Nomes deste cliente").
- **vínculo** (`vinculos_de_cliente`, 0012): "o nome X é o cliente Y". Junta
  as fichas no arquivo, na ficha e no extrato; o boletim e o papel continuam
  com o nome do Sisloc. Um nível só: o cliente de um vínculo não se junta a
  outro. Desfazer é apagar — não tem número dentro. A conta é `chaveDaFicha`
  (`lib/medicoes/arquivo.ts`).
- **painel executivo** (`/controle`): a aba "Por cliente" e a aba "Todos os
  clientes", onde cada um entra com a SUA posição mais recente.
  O painel e o relatório recortam por **base** (a região do controle) e por
  **tipo** (manutenção, locação, indenização): `?base=SUL&tipo=locacao`. O
  recorte filtra as células em `carregarControle`, e a evolução de um recorte
  sai delas (`serieDasCelulas`), não do total do cliente.
- **padrão das telas**: cartões em quadro e painéis que recolhem
  (`CartaoDoQuadro`, `Painel`), não tabela linha a linha. Tabela fica para o
  papel e para o histórico.
- **controle**: a planilha "CONTROLE DE MEDIÇÕES" — manutenção, locação e
  indenização (extravios) de um cliente, por **região**, num **período**. Não é
  o boletim: é o contrato inteiro, lançado no sistema ou importado da aba do
  mês enquanto a planilha existir.
- **região encerrada** (controle, 0028, `encerrada_em`): a região que deixou
  de existir (INTERIOR) não se apaga — os valores dela são append-only e
  contam no saldo, no painel e no histórico. "Remover", no cartão da região
  em `/controle/lancar`, a **encerra** a partir do mês aberto: ela some do
  lançamento desse mês em diante, a não ser que ainda tenha saldo a faturar
  ou valor lançado no mês — aí fica, marcada, até zerar
  (`regioesDoLancamento`). As encerradas ficam no pé da página, com
  "Reabrir". Faturamento e diretoria (a policy de alterar região).
- **período**: um mês — o mês da MEDIÇÃO, e não o da aba da planilha. A
  planilha nomeia a aba pelo mês em que fecha: a aba SETEMBRO é a medição de
  agosto, o período "Agosto 2026" (0016). Em outubro se lança setembro. Guarda
  o medido e o faturado DO MÊS; o saldo anterior
  não se digita nem se grava — sai da soma dos meses de antes
  (`controle_posicao`, 0006). Agosto: medido 100, faturado 30 → saldo 70.
  Setembro: saldo de agosto 70 + medido − faturado. Corrigiu agosto, setembro
  acompanha. O histórico da planilha foi convertido pela 0006 sem mudar
  nenhum saldo; onde a planilha zerou saldo sem faturar, ficou medido negativo
  naquele mês (o ajuste que ela fazia calada).
- **importar a planilha** (enquanto ela existir): "Importar da planilha" no
  lançamento lê o .xlsx (ou a colagem da aba), acha a aba do MÊS SEGUINTE
  (`abaDaMedicao`: a medição de agosto está na aba SET) e preenche o quadro — medido do mês = medido da planilha − saldo anterior do sistema, e o
  saldo que fica é o da planilha. Não salva sozinho; saldo zerado sem faturar
  aparece como aviso para conferir.
  A planilha de **medições em aberto** ("MEDIÇÕES EM ABERTO SEM FATURAMENTO",
  abas "ÁGUAS DO RIO - OUTUBRO") também entra, reconhecida pelos três SALDO A
  FATURAR no título (`formatoDaAba`): cada região tem uma linha por mês ainda
  em aberto. Medido = as linhas do mês da medição; saldo = a soma do SALDO A
  FATURAR da região; faturado = anterior + medido − saldo (NORTE em setembro:
  16.606 de agosto, 11.006 medidos, saldo 11.006 → 16.606 faturados). Quando
  o faturado daria negativo numa categoria e positivo noutra da mesma região, é
  **compensação** de meses antigos (o crédito de R$ 101,33 da locação de julho
  da SUL abatendo a manutenção de junho): ela vai para o MÊS ANTERIOR ao salvar
  (faturado −101,33 numa, +101,33 na outra, com observação; o total de lá não
  muda), e o mês importado fica igual à planilha. O que sobrar sem par vira
  ajuste no medido, e a tela avisa (`lerAbaEmAberto`, `doEmAbertoParaOMes`).
- **recebimento** (financeiro, `/controle/receber`, 0007): faturado não é
  pago. O mês guarda o recebido nele, numa tabela própria
  (`controle_recebimentos`) — na mesma linha do medido, o faturamento
  apagaria o que o financeiro lançou. a receber = abertura + faturado −
  recebido, e passa sozinho de um mês para o outro. Começa num **mês de
  início** por cliente (`controle_recebimento_inicio`): antes dele nada conta,
  porque o histórico não tem o que foi pago; no mês de início, a **abertura**
  de cada base é o que já estava a receber. Só financeiro e diretoria lançam
  (a RLS confere o papel).
- **idade do aberto**: de que mês é cada real do saldo a faturar e do a
  receber. O que sai abate primeiro o mais antigo (é como se cobra); o que
  sai a mais vira crédito e abate o que entrar depois — assim a idade soma
  exatamente o saldo. Faixas: do mês, 1 mês, 2 meses, 3 ou mais. A abertura
  do recebimento conta como velha. Conta em `lib/medicoes/controle.ts`.
- **cadastro de bases** (`/bases`, 0010): responsável, e-mail, telefone,
  local da obra, observação e papel de cada base. O boletim novo nasce com
  eles (e, no que o cadastro não diz, com os do último boletim da base) e com
  o próximo Documento Nº da base ("08" → "09"). Base nova entra no cadastro
  ao abrir o primeiro boletim. A base se acha pela chave do nome
  (`chave_do_nome` no banco = `chaveDoCliente` no código). Editar a base não
  muda boletim que já existe; "Puxar dados da base" traz para o aberto.
- **regional**: a região do controle onde fica a base (Norte, Sul, Leste,
  Baixada I e II, Comunidade, Interior, Grande Diâmetro, VCG, Vila Kosmos).
  É campo do cadastro de bases (`0015`), porque o nome da base nem sempre a
  diz ("PENHA - CAV NORTE" é VCG); nasceu das pastas dos arquivos de agosto e
  setembro. A tela inicial filtra por ela (`?regional=VCG`), na ordem das
  regiões do controle, e a base sem regional aparece em "Sem regional".
- **PDF de todos** (`/boletins/lote?mes=&regional=&base=`): os papéis dos
  boletins apresentados de um recorte, um por página, num PDF só — a pasta da
  regional de uma vez. O aberto fica de fora (é prévia). O papel é o mesmo da
  folha de cada boletim (`PapelDoBoletim`).
- **mês de referência**: o "AGOSTO/2026" do boletim. A tela inicial filtra
  por ele (e pela base), e os números do topo passam a ser os do recorte. O
  mês se acha pela chave (`ordemDaReferencia`), não pela grafia; fica no
  endereço (`/?mes=202608`) para voltar do boletim sem perder o filtro.
- **colagem**: a lista do Sisloc copiada e colada, com a linha de títulos.
  Ela agrupa as OMs por cliente e base, e cada grupo vai para o boletim
  ABERTO da base — o mês se lança aos poucos no mesmo BM até o fechamento.
  Antes de abrir, "Editar destino" no cartão troca a base (a do cadastro, ou
  uma nova com o nome que se escrever), o Documento Nº e o mês de referência.
  O mês do BM novo é o mês em que se lança (`mesDaColagem`), não o da data
  das OMs: a OM que chegou em 23/09 e entra em outubro é do BM de outubro,
  porque o de setembro já saiu. E o "BASE" da frente do nome do Sisloc não
  conta para achar a base (`chaveDaBase`: "BASE SUL - ROCHA" é a "SUL - ROCHA").
  A base se procura também no **grupo** do cliente (o vínculo): o Sisloc põe
  a mesma base ora no "AGUAS DO RIO 4 SPE", ora no "AEGEA SANEAMENTO…", e a
  ficha de um nome vira a do outro ao abrir, com a regional
  (`baseDaColagem`, `copiaDaBase`). Sem a do nome, a de nome **quase igual**
  — três quartos das palavras, sem plural nem ordem: "GRANDES DIÂMETROS VILA
  KOSMOS" é a "GRANDE DIÂMETRO - VILA KOSMOS", "INTERIOR LESTE" é a "LESTE -
  INTERIOR" — vem escolhida com aviso para conferir; menos que isso, as
  parecidas aparecem para escolher. A base sem regional com o nome do Sisloc
  (a que a colagem abria em branco) perde para a certa.
- **BMs em aberto** (`/boletins/abertos`): a conferência dos boletins que
  recebem OMs o mês todo, por regional, um cartão por base. Cada cartão diz o
  que pede antes de fechar (`pendenciasDoAberto`, `lib/medicoes/abertos.ts`):
  é de mês anterior ao que se lança, a base tem outro aberto, a base está fora
  do cadastro ou sem regional, sem OM, OM sem valor, ou parado há 7 dias ou
  mais. Nada disso se grava: sai na hora. O menu não conta os abertos: contar
  pedia três consultas a cada tela, e o sistema ficou lento.
- **pasta da base** (`/boletins/base?cliente=&base=`): o mini arquivo da base
  dentro do cliente. Na tela inicial, cada cliente mostra uma pasta por base
  (ou, no chip "Todos os boletins", os boletins soltos); a pasta abre com os
  BMs abertos em cima, com o que pedem, e os apresentados mês a mês. Os
  outros nomes da base caem na mesma pasta (`chaveDaPasta`,
  `lib/medicoes/pastas.ts`).
- **outros nomes da base** (`bases.apelidos`, 0017): o Sisloc escreve "BASE
  LESTE- MARICÁ" para a "LESTE - MARICÁ" do cadastro. Quando alguém escolhe a
  base certa para um nome que não batia, o nome entra nos outros nomes dela, e
  da próxima colagem o grupo vai sozinho (`acharBase` olha o nome e eles).
- **contrato** (`/contratos`, 0013): com quem, o quê, até quando, quanto e
  por qual índice. O cadastro se corrige; o que MUDA o contrato é **aditivo**
  (prorrogação, reajuste, acréscimo ou supressão, encerramento), que não se
  edita — o lançado por engano a diretoria apaga. A vigência e o valor de hoje
  e o **medido** (o do controle do cliente nos meses da vigência, pelas
  categorias do contrato, pela chave e pelo vínculo) saem de
  `contratos_atual`. A situação (vigente, vence logo, vencido, encerrado), o
  próximo reajuste e os alertas dependem de hoje e saem de
  `lib/medicoes/contratos.ts`. O reajuste registrado cobre o aniversário a até
  meio ano dele. O contador do menu é o de contratos pedindo ação (vence,
  venceu, reajuste sem registro, 90% do valor medido, o valor que acaba
  antes do prazo no ritmo atual). Faturamento e diretoria lançam.
- **ciclo** (0018): o período do contrato entre a assinatura e a primeira
  **renovação**, ou entre duas renovações. A renovação é um aditivo com o
  período e o valor do ciclo que ela abre, e o consumo recomeça do zero —
  a não ser que o termo **incorpore o saldo** do anterior. Os ciclos não são
  tabela: saem dos aditivos em `ciclosDoContrato`, e o mês a mês sai de
  `contrato_meses` (medido e faturado do controle por contrato e mês).
- **regionais do contrato** (`contratos.regioes`, 0019): o cliente do contrato
  é o do controle (ÁGUAS DO RIO / AEGEA), e a regional que ele cobre (BAIXADA
  II) é este campo — vazio, todas. Regional escrita no nome do cliente deixa o
  contrato sem medido; `acertar-regional-dos-contratos.sql` acerta os que
  foram cadastrados assim.
- **saldo conferido** (`contratos.saldo_conferido` e `saldo_ate`, 0020): o
  que o time sabe que RESTA, depois do faturamento de um mês do controle. É o
  número que a casa tem na mão — o controle só começa em março/2025, e o
  faturado de antes o sistema não vê. **Valor global** é o total do papel, e
  pode ficar vazio. Com os dois, a diferença é o **faturado antes do sistema**
  e o percentual consumido fica certo; só com o conferido, há saldo e ritmo sem
  percentual; sem nenhum, é preço unitário. Os contratos foram cadastrados com
  o que resta no valor global, e `passar-o-que-resta-para-o-saldo.sql` troca.
- **saldo do contrato**: o valor do ciclo menos o **faturado** (ou o conferido
  menos o faturado depois dele) — anda sozinho quando a nota sai. O medido que ainda não virou nota aparece ao lado, como
  **medido a faturar**. Os alertas de consumo (80% avisa, 90% pede ação) e o
  **ritmo** (média do medido dos últimos 6 meses do ciclo) olham o medido, que
  é o que de fato gasta o contrato.
- **medição de locação** (`/locacao`, 0023): a planilha padrão da AEGEA (aba
  "EVIDÊNCIAS - OS & Equip."), de **todas as bases e todos os contratos** do
  mês. O time exporta do Sisloc o "Boletim de medição" de cada base em PDF e
  **arrasta** em `/locacao`: o servidor lê o PDF (`linhasDoPdf`, com `unpdf`) e
  `lerBoletimDeLocacao` tira base (o Entrega sem o endereço), fichas, remessas
  e cada linha; a soma confere com o TOTAL GERAL do Sisloc. Nada se grava até
  "Gravar"; o boletim reimportado (mesmo código do Sisloc) troca o anterior.
  Acessório a R$ 0,00 fica gravado e fora da planilha.
- **medição por superintendência** (0025): a AEGEA recebe uma medição por
  superintendência — GRANDE DIÂMETRO, VCG, BAIXADA 1… —, e não uma do mês.
  A medição é uma por cliente, mês e **superintendência** (o campo do
  cabeçalho); na lista, quem importa diz para qual vai, e cada boletim cai na
  dessa superintendência no mês do período dele. Dentro de uma medição, o
  importado vai para ela (só os do mês dela). O boletim reimportado (mesmo
  código do Sisloc) sai de qualquer medição do cliente no mês e vem para a
  escolhida — é assim que o importado na superintendência errada muda de
  lugar. Com o mês dividido, a soma automática da manutenção não vale (cairia
  inteira em cada uma): a manutenção é a dos BMs arrastados, e o mesmo BM não
  entra em duas medições.
- **medição fechada** (0025, `fechada_em`): nada entra nem sai — boletim,
  linha, BM — e o cabeçalho fica. O faturamento e a diretoria fecham;
  reabrir é só da diretoria. A trava é da RLS (policies restritivas com
  `locacao_aberta()`); a tela só esconde os botões.
- **excluir o BM** (manutenção): o aberto por engano se exclui na tela do BM
  ("Excluir BM aberto por engano"), com as OMs — que ficam livres para entrar
  no BM certo —, os andamentos e a ligação com a medição de locação. Só o
  aberto, e só quem o abriu ou a diretoria (a RLS da 0002); o que já foi ao
  cliente se reabre antes. O BM numa medição de locação **fechada** não se
  exclui (`apagarBoletim`). O relatório de manutenção da OM fica: ele é da
  OM, não do BM.
- **excluir a medição** (locação): a aberta por engano (superintendência ou
  mês errado) a **diretoria** exclui, com tudo dela — boletins do Sisloc,
  linhas, BMs incluídos e descontos e acréscimos. Os BMs de manutenção em si
  ficam: sai só a ligação. A fechada se reabre antes (`excluirMedicao`; a RLS
  da 0023 só deixa a diretoria apagar).
- **descontos e acréscimos** (locação, 0026, `locacao_ajustes`): vários de
  cada, com descrição, em R$ ou em percentual. O percentual é sobre o
  **subtotal** da medição (locação + manutenção), e não um sobre o outro. O
  valor em reais e o total não se gravam: saem de `contaDosAjustes`. No PDF,
  uma seção depois da manutenção e o total já com eles; na planilha, uma
  linha "DESCONTO - …" (negativa) ou "ACRÉSCIMO - …" depois da manutenção, e
  o TOTAL da coluna já sai certo (`linhasDosAjustes`). Faturamento e diretoria
  lançam, e só em medição aberta.
- **grupo do cliente** (locação): a AEGEA aparece no Sisloc com cinco nomes
  ("AEGEA SANEAMENTO E PARTICIPAÇÕES S.A", "AGUAS DO RIO 1 SPE S.A", "AGUAS
  DO RIO 4 SPE S.A", "… - COMERCIAL") e a medição é do "ÁGUAS DO RIO /
  AEGEA". Os cinco estão ligados a ele pelo **vínculo** (0012), e a mesma base
  tem ficha em mais de um. A ficha de uma base se acha **no grupo** — pelo
  nome ou outro nome, sem o "BASE" da frente —, ficando com a **completa**
  (município, superintendência e bloco), depois a do mesmo nome de cliente
  (`acharFicha`, `fichaCompleta`). A Rio+ é outro grupo.
  `juntar-fichas-da-aegea.sql` (com a prévia `previa-juntar-fichas-da-aegea.sql`)
  fez o acerto de uma vez: os vínculos, as fichas duplicadas que a importação
  criou vazias, o município inventado e a RIO NORTE (BLOCO 4).
- **seletor de base** (locação): cada boletim do Sisloc lido mostra a ficha
  que achou; sem a do nome, já vem escolhida a **parecida** completa do grupo
  quando o nome bate em boa parte (`semelhancaDeNomes` ≥ 0,6 — a "CORTADOS -
  BONSUCESSO" da locação é a "CORTADOS - NORTE" da manutenção), e a lista traz
  as parecidas primeiro (`basesParecidas`). **Associar** a uma existente
  guarda o nome nos outros nomes dela (da próxima vez vem sozinho);
  **cadastrar nova** já pede projeto, município, superintendência, bloco e
  coordenador. Depois de importado, "**Trocar ficha**" em cada base da
  medição (`trocarFichaDoBoletim`) e em cada BM (`acertarBaseDoBm`, que grava
  a escolha em `locacao_manutencoes.base_id`, 0027) — a ficha vazia já abre
  com o seletor. A sugestão pelo nome (`sugestaoDaBase`) só dá o projeto e o
  bloco: município e superintendência não se inventam.
- **casamento** (locação): a manutenção casa com a locação pela **ficha** —
  o BM e o boletim do Sisloc da mesma base. A medição mostra, em cada base,
  "Manutenção que casa", e em cada BM "casa com a locação de …" ou "não casa";
  o resumo do PDF junta por município · superintendência · bloco pela chave,
  sem espaço, acento nem maiúscula. `diagnostico-bases-da-locacao.sql` (só lê)
  diz, medição a medição, o que casou e o que não.
- **posição** (locação): a vaga de um equipamento na frente. A **troca** não é
  equipamento a mais: o Sisloc marca "Subs." no que SAIU, e o substituto entra
  no dia seguinte (ou no mesmo dia), na mesma ficha, do mesmo tipo ou do mesmo
  kit (o título sem quantidade, "CORTADORA DE PISO HUSQVARNA").
  `posicoesDoBoletim` monta a corrente — não se grava. Na planilha, a troca sai
  numerada (26.1, 26.2) com a coluna TROCA dizendo quem substituiu quem.
- **campos da AEGEA na base** (0023): projeto, município, superintendência e
  bloco, e o **coordenador** da AEGEA na base — digitados uma vez no cadastro,
  em maiúsculas, e não em cada linha. Base nova entra no cadastro na
  importação, com o que o nome já diz (`sugestaoDaBase`). As linhas de
  MANUTENÇÃO do fim da planilha somam os boletins de manutenção apresentados
  no mês, por projeto, município, superintendência e bloco da base. A planilha
  (`/locacao/{id}/planilha`, com `exceljs`) é preenchida **no arquivo deles**:
  o molde (`lib/medicoes/molde-aegea.ts`, o .xlsx deles sem os dados, em
  base64) traz as abas, as células mescladas, as cores e o TOTAL; o sistema
  escreve o cabeçalho e as linhas no formato da linha 14 do modelo. Depois do
  CHECK SERVIÇO vêm as colunas da casa: POSIÇÃO, TROCA, COORDENADOR, BASE
  (SISLOC) e REMESSA. O **PDF da casa** (`/locacao/{id}/folha`, `PapelDaLocacao`)
  é o mesmo conteúdo no papel moderno: a faixa azul, o resumo por município,
  superintendência e bloco, cada base com as posições e as trocas destacadas,
  a manutenção do mês e o total — A4 em pé, pelo "Salvar como PDF". Leva o
  cabeçalho da planilha inteiro (Identificação) e, em cada base, projeto,
  município, superintendência, bloco e o coordenador da AEGEA — em vermelho
  quando falta no cadastro.
- **manutenção da área na locação** (0024): embaixo da locação, a planilha e
  o PDF levam a manutenção. A faturista exporta o PDF dos BMs de manutenção da
  área (o papel de um boletim, ou o "PDF de todos") e arrasta no painel
  "Manutenção da área" da medição. O PDF só diz **quais** boletins são: as
  OMs impressas nele (`omsNoTexto`) acham no banco os boletins que têm a maior
  parte delas no texto (`boletinsDoPdf`) — o número que coincide com a OM de
  entrada de outro BM não basta. O valor vem do próprio boletim, **uma linha
  por BM** com o total dele (`linhasDosBms`: "MANUTENÇÃO", o período do mês,
  os dados da base do BM e o documento do BM na coluna REMESSA — o feitio das
  linhas MANUTENÇÃO que a planilha da AEGEA já trazia); `locacao_manutencoes`
  guarda só a escolha. Sem nenhum BM incluído, vale a soma automática dos boletins
  apresentados no mês, como antes (`manutencaoDaMedicao`).
- **relatório de manutenção** (`/relatorios`, 0021): o anexo que o Águas do
  Rio pede para cada OM cobrada — o "RELATÓRIO DE MANUTENÇÃO DE EQUIPAMENTO",
  que a orçamentista preenchia no Excel. Ela faz na hora, com o Sisloc aberto:
  copia a OM na grade (com a linha dos títulos) e **cola no leitor** de
  `/relatorios`, que abre o relatório já com equipamento, patrimônio, data,
  tipo, comprovante de retirada, valor e superintendência (o "Nome local de
  entrega"); várias OMs coladas viram uma lista. A colagem vai ao formulário
  pelo `sessionStorage` da aba — nada se grava até gravar —, e o formulário
  tem o mesmo "Colar do Sisloc". **A OM não se lê da medição nem do Estoque**:
  é a colagem que preenche, e só o que está em branco (`preencherComLeitura`).
  A medição só diz em que boletim a OM está e confere o total contra o valor
  cobrado. As três fotos (retirada, em manutenção, entrega) se **colam**
  (Ctrl+V no quadro, ou o botão Colar), sem salvar arquivo; vão reduzidas
  para o bucket privado `medicoes-relatorios`. Cada Gravar é uma versão nova,
  a última manda; o total é a soma dos materiais e não se grava. O papel
  (`/relatorios/om/{om}/folha`) é o **da casa**, moderno, sem assinatura
  (`folha/moderno.tsx`); a cópia da planilha do cliente continua em
  `?papel=planilha` (`folha/planilha.tsx`). Grava quem lança o boletim. A
  forma do que se grava está em `lib/medicoes/relatorio.ts`.

## Aparência
- App instalável (PWA): `app/manifest.ts`, `public/sw.js` e o convite de
  `components/instalar.tsx`. O ícone é próprio — a prancheta do boletim com
  barras de medição, traço branco no marinho da casa (`public/icone.svg`, e os
  PNGs gerados dele). Ícone novo pede subir o nome do cache no `sw.js`.

## Estado
- [~] Fase 1 — a base: schema `medicoes`, perfis e papéis, boletim de medição
      de manutenção (vindo do Estoque), papel no modelo TESTE 2, comprovantes da
      OS e do Roteiros. Migrações `0000` a `0003` **aplicadas** no projeto
      compartilhado, com as conferências em `✓ ok`. Falta a primeira semana de
      uso com o faturamento.
- [~] Fase 2 — um papel por cliente (TESTE 2 e Rio+) com a OM faturada uma a
      uma (`0004`), e o controle de medições (`0005`): manutenção, locação e
      indenização por região e período, append-only, com o saldo em view. O
      histórico da planilha (abas ABR/2025 a SET/2026, ou seja, as medições de
      mar/2025 a ago/2026 depois da `0016`; 305 células) entra por
      `supabase/scripts/semear-controle-aguas-do-rio.sql`, e os totais batem
      com o RESUMO EXECUTIVO. `0004` a `0006` e a semente **aplicadas**. Falta
      rodar um mês lançando no sistema.
- [~] Fase 3 — o painel do controle (`/controle`): indicadores, as três
      categorias, evolução, saldo por região, relatório por base para o
      WhatsApp e o histórico — ao vivo, relendo a cada minuto, com a variação
      contra a foto anterior. O relatório (`/controle/relatorio`), de uma base
      ou de todas, sai em PDF A4 e vai por e-mail (o e-mail abre pronto; o PDF
      se anexa à mão — link de e-mail não leva arquivo). Os contratos vieram na Fase 6.
- [x] Os boletins de agosto/2026 do Águas do Rio / AEGEA (41, 167 OMs,
      R$ 227.975,00) entraram por `supabase/scripts/importar-boletins-agosto-2026.sql`,
      depois da `0008`. A primeira versão lia só as 16 linhas do modelo e
      deixou duas OMs da Setorizada Leste de fora;
      `corrigir-agosto-setorizada-leste.sql` completa.
- [~] Os de setembro/2026 (41, 145 OMs, R$ 195.477,00) entram por
      `importar-boletins-setembro-2026.sql`, depois da `0014`. Os scripts
      saem de um leitor que vai até a linha do TOTAL (o modelo cresce quando
      inserem linhas) e confere cada boletim contra o total do arquivo.
- [~] Os da Rio+ Saneamento, de dezembro/2025 a setembro/2026 (51, 104 OMs,
      R$ 64.550,00), entram por `importar-boletins-rio-mais-2026.sql`, no
      papel `rio_mais`, fechados no dia 2 do mês seguinte. A fonte é o PDF de
      cada boletim (três planilhas vieram corrompidas); as cópias "SEM
      MANUTENÇÃO" das pastas entram uma vez só. Todas as OMs entram PENDENTE:
      o faturado se marca pela planilha de saldo a faturar, e é o que faz
      `faturar-rio-mais-pela-planilha.sql`: os 51 passam a enviados, 39 a
      faturados com a NF na observação, e os 12 que sobram (R$ 18.822,00)
      batem com a manutenção pendente da aba MEDIÇÕES SETEMBRO 2026.
      O controle da Rio+ (`semear-controle-rio-mais.sql`) sai da mesma
      planilha: uma região por base, dezembro/2025 (a abertura) a setembro/2026.
      Na Rio+ a aba já tem o nome do mês da medição (não há o recuo da `0016`),
      e o saldo de cada período bate com o SALDO A FATURAR da aba.
- [~] Fase 4 — o financeiro: recebimento (`0007`) com mês de início e
      abertura, e a idade do saldo a faturar e do a receber no painel. `0007`
      aplicada; falta o financeiro definir o início e a abertura de cada cliente.
- [~] Fase 5 — o dia a dia: o papel do Águas do Rio 2026 (`0008`), o período
      do boletim pela chegada (`0009`), o cadastro de bases com o próximo
      Documento Nº (`0010`), o filtro por base na tela inicial, no extrato e no
      arquivo, cada time lançando o que é seu (`0011`) e os nomes do mesmo cliente
      juntados no arquivo (`0012`). `0008` a `0010` **aplicadas**, e os
      boletins de agosto importados. Falta aplicar a `0011` e a `0012`, juntar
      os nomes do Águas do Rio / AEGEA, completar o cadastro de bases
      (responsável e local da obra) e rodar outubro inteiro no sistema com a
      planilha ao lado.
- [~] Fase 6 — os contratos (`0013`): cadastro, aditivos, a vigência e o valor
      de hoje contra o medido do controle, o reajuste pelo aniversário, os
      alertas no quadro, na ficha do cliente e no contador do menu. Falta
      aplicar a `0013` e cadastrar os contratos vigentes, a começar pelo do
      Águas do Rio / AEGEA. Com a `0018`, os ciclos: a renovação como aditivo
      (inclusive as que já aconteceram), o saldo pelo faturado, o gráfico de
      consumo com a projeção, o mês a mês e o alerta do valor que acaba antes
      do prazo. Falta aplicar a `0018` e lançar as renovações passadas.
- [~] O mês da medição (`0016`): os períodos recuam um mês para ter o nome do
      mês medido; nenhum saldo muda. Falta aplicar.
- [~] O relatório de manutenção do Águas do Rio (`0021`): o leitor que lê a
      OM colada do Sisloc, o formulário com as fotos coladas, o papel da casa
      (e o da planilha do cliente) e o arquivo. `0021` **aplicada**,
      conferência em `✓ ok`. (Uma `0022` que lia a OM no Estoque foi desfeita
      antes de ir ao banco; se tiver rodado, `tirar-a-leitura-do-estoque.sql`
      desfaz.) O que falta não é código: preencher o primeiro mês no sistema
      em vez do Excel.
- [~] A medição de locação do VCG (`0023`): leitura do PDF do Sisloc, a
      medição do mês, as trocas em posições, os campos da AEGEA e o coordenador
      no cadastro de bases, e a planilha da AEGEA com as linhas de manutenção.
      Falta completar projeto, município, superintendência,
      bloco e coordenador das bases, e importar o primeiro mês ao lado da
      planilha digitada. `0023` **aplicada**. A `0024` traz os BMs de
      manutenção da área para dentro da medição, pelo PDF deles, uma linha por
      BM. A `0025` separa a medição por superintendência e a fecha
      (**aplicada**); a `0026`, os descontos e acréscimos (**aplicada**); a
      `0027`, a ficha escolhida para o BM (**aplicada**), com o acerto das
      fichas da AEGEA (`juntar-fichas-da-aegea.sql`). Depois: a
      tabela de preço por contrato e a locação alimentando o controle.
- [~] A manutenção do controle vem dos boletins (`0029`), de janeiro/2027 em
      diante. Falta aplicar, completar a regional de toda base e acabar a
      regularização dos BMs antigos até 31/01/2027.
- As provas de RLS de todas as migrações estão em
  `supabase/scripts/provar-as-travas.sql` (trechos 1 a 30).
