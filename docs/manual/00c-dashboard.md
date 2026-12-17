# 00c · Dashboard (Cockpit e demais painéis)

**Área:** Visão geral · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 22/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

A tela `#dashboard` é a primeira coisa que se vê ao abrir o CRM — 8 painéis em abas (Cockpit, Comercial, Processos, Processual, Agenda, Financeiro, Produção, Parceria), cada um puxando de endpoints próprios em `/api/dashboards/*`. O Cockpit é o painel-mãe (dinheiro + prazos + intimações + agenda do dia num só lugar); os outros 7 são recortes gerenciais por área. Este documento nasceu de uma auditoria completa pedida pela usuária em 22/09/2026, depois de um bug real: clicar no KPI "Inadimplência" sempre abria o Financeiro na Visão geral, sem filtro nenhum.

## Contexto

Consulte pra entender o que cada número do Dashboard significa de verdade (a conta por trás do rótulo), pra onde cada clique leva, ou se um problema que você notou já é conhecido.

## Pesquisar cliente (desde 18/10/2026)

No topo dos Dashboards, acima das abas, o campo "🔎 Pesquisar cliente" acha o cliente por nome, CPF, telefone ou número do processo e abre tudo dele: dativo, parceria ou próprio, processos, financeiro, acordos e repasses, movimentações, prazos, audiências, propostas, contratos e documentos. Detalhes em [01-clientes](01-clientes.md), "Visão completa do cliente".

## Os 10 painéis

Abas em `#dashboard` (papel `comercial` só vê Comercial e Agenda):

| Painel | Pra que serve |
|---|---|
| **Cockpit** | Painel-mãe — tudo que precisa de atenção hoje: dinheiro, prazos, intimações, movimentações a verificar, agenda do dia. |
| **Comercial** | Saúde do funil de vendas — leads, conversão, ticket médio, custo de aquisição por canal. |
| **Processos** (Monitoramento) | Saúde do monitoramento automático (DJEN/OAB) — quantos processos acompanhados, tribunais, movimentação recente. |
| **Processual** | Volume de processos ativos/suspensos/encerrados, peças pendentes, prazos e audiências próximas. |
| **Agenda** | Recorte "o que vence hoje" — prazos, compromissos e tarefas do dia, separado da Agenda completa. |
| **Financeiro** | Central de dinheiro — previsto × realizado, projeção de caixa, DRE, inadimplência, resultado por área. |
| **Produção** | Saúde da esteira de redação de peças — atrasados, pendências abertas, produtividade por pessoa. |
| **Resultados** | "Resultado por processo" — taxa de sucesso, % obtido sobre o valor da causa, honorários recebidos/a receber por caso e provisão do que ainda deve entrar. Exporta CSV. |
| **Metas (OKR)** | Os 3 objetivos do trimestre e os 8 resultados-chave, cada um com o valor de agora, a meta, a barra de progresso e a situação (verde/amarelo/vermelho). Ver "Metas (OKR)" abaixo. |
| **Parceria (protocolados)** | Fechamento mensal por parceiro — o que foi protocolado, pra reconciliar repasse. |

## Cockpit — o que cada número significa

Todo KPI do Cockpit tem um clique que leva pra algum lugar (`stat()`, `public/app.js`) — desde 22/09/2026, os que apontam pro Financeiro ou pro funil de Leads já abrem na aba/etapa certa (antes caíam sempre na tela padrão, sem filtro):

- **A receber até hoje / A receber (7 dias)** — soma de recebíveis pendentes (vencidos ou vencendo) somando 6 fontes: contratos de cliente, parcelamentos, audiências de correspondente, pagamentos do dativo, parcelas de acordo e prêmios de êxito. Sem filtro por usuária (deliberado). Clique → Financeiro, aba **A Receber** (ainda sem filtro de data pré-aplicado — ver "O que ainda falta").
- **A pagar (7 dias)** — despesas + repasses + saídas de caixa vencendo em 7 dias. Clique → Financeiro, aba **Contas a Pagar** (ainda abre no mês corrente, não numa janela de 7 dias — ver "O que ainda falta").
- **Inadimplência** — soma do que já está vencido, mesmas 6 fontes do "A receber", calculada por `getFinanceSummary()`. Clique → Financeiro, aba **Inadimplência** — essa aba mostra uma fila de cobrança **só de parcelas de cliente** (é a única fonte onde "renegociar"/"cobrança jurídica" fazem sentido), então pode ser um valor menor que o KPI — isso é esperado, não é mais uma divergência por bug (ver [Cobrança e parcelas](08-cobranca.md#inadimplência-e-renegociação)).
- **Tarefas pendentes** — contagem de tarefas não concluídas/canceladas. Clique → Prazos & Tarefas (tela cheia, sem filtro só nas pendentes).
- **Propostas em análise** — leads parados na etapa "Negociação" do funil comercial. Clique → funil de **Leads**, rola e destaca a coluna Negociação.
- **Total a protocolar / Protocolados no mês** — contagem de casos nas etapas pré-protocolo / contagem de "etapa_protocolado" na linha do tempo do mês. Clique → esteira de Produção (sem filtro nas etapas certas).

Painéis (listas com botão "Abrir →"): Prazos críticos (72h), Intimações a confirmar, Movimentações a verificar, Agenda de hoje. Cada item tem um botão "Resolver" — pra prazo/intimação/agenda é uma soneca de 1 dia (some até meia-noite, volta se a causa raiz não for tratada na tela de origem); pra **Movimentações a verificar**, "Resolver" agora fecha o alerta de vez (não existia mais nenhuma outra tela que fizesse isso).

## O que já foi corrigido (22/09/2026)

1. ~~"Inadimplência" calculada de 4 jeitos diferentes~~ — **Cockpit e o topo do Financeiro agora usam a mesma função** (`getFinanceSummary()`); o painel de aging (Inteligência financeira) passou a somar as mesmas 6 fontes, não só 3. A aba de fila de cobrança continua com escopo próprio de propósito (só parcelas de cliente — ver acima) e agora recalcula sozinha todo dia às 6h50, não só quando alguém clica "Recalcular agora".
2. ~~"Propostas em análise" apontava pra tela errada~~ — agora vai pro funil de Leads e destaca a coluna certa.
3. ~~"Movimentações a verificar" nunca fechava de vez~~ — "Resolver" agora marca `status='resolvido'` na tabela de origem (a coluna já existia, só nunca era escrita) — o item some pra sempre, não só até meia-noite.
4. ~~Dados calculados no backend, nunca mostrados na tela~~ — Processual ganhou as listas "Prazos vencidos" e "Processos por fase"; Agenda ganhou "Prazos vencidos" (explicando o KPI "Vencidos" que já existia sem lista nenhuma). `prazos_semana`, `reuniões futuras` e `audiências` (painel Agenda) foram deixados de fora de propósito — a tela já tem escopo de "hoje", exibi-los ali duplicaria a Agenda completa.
5. ~~Duas contas idênticas em dois arquivos~~ — "Total a protocolar" e "Peças pendentes" agora chamam a mesma função (`totalAProtocolarSql()`, `src/services/productionSla.ts`).

## O que ainda falta

6. **KPIs de data aproximada não filtram por data ao chegar no destino** — "A receber até hoje" e "A receber (7 dias)" levam pro mesmo lugar (aba A Receber sem filtro de data aplicado), então não dá pra distinguir um do outro só chegando lá; "A pagar (7 dias)" cai no mês inteiro, não numa janela de 7 dias.
7. **Painéis Comercial, Processos (Monitoramento), Processual, Agenda e Financeiro não têm nenhum clique** — todo número é só leitura, sem link pra investigar mais fundo (diferente do Cockpit e da Produção). Maior escopo — precisa decidir, painel por painel, pra onde cada número deveria levar.

## Resultados — como cada número é calculado (07/10/2026)

Fonte: `GET /api/dashboards/resultados` → regra pura `src/services/resultadoProcessos.ts` (testes em `tests/resultadoProcessos.test.mjs`). Entram os casos com número de processo (`cases.case_number`), exceto os recusados.

- **Taxa de sucesso** = casos com resultado `acordo`, `procedente` ou `procedente_parcial` ÷ todos os casos com `cases.resultado` preenchido. Defesa (cliente ré) conta.
- **Obtido sobre a causa (média)** = soma de `valor_obtido` ÷ soma de `valor_causa`, só nos casos de sucesso que têm os dois valores e em que a cliente é autora.
- **Honorários recebidos / a receber** = soma das receitas (`financial_records`, tipo receita, pago × pendente) ligadas ao caso, direto (`case_id`) ou pelo acordo do caso (`agreement_id`). Inclui entradas de parceria.
- **Provisão** (só casos em andamento) = valor da causa × taxa de sucesso × média obtida × honorário do caso. O honorário do caso é 30% se o caso é próprio; em parceria é a parte do escritório (`success_fee_percent` × (100 − `partner_split_percent`)%, ex.: Infinity Law = 15%). Ficam fora: **dativo** (o valor vem do arbitramento) e **defesa** (o ganho é economia). Caso sem valor da causa também fica fora, e o painel avisa quantos são.

## Metas (OKR) — desde 30/11/2026

Pedido da Jessica ("vamos fazer", depois da conversa sobre KPIs e OKRs de CRM jurídico). Aba **Metas (OKR)** em Dashboards. As setas ‹ › trocam o trimestre. Só leitura, exceto o botão **Mudar meta** (só administrador), que vale só para aquele trimestre; deixar em branco volta à meta padrão.

| Objetivo | Resultado-chave | Meta padrão | Como é calculado |
|---|---|---|---|
| Crescer com previsibilidade | Meses com a meta de faturamento batida | 3 meses | Recebido (regime de caixa) ≥ meta do mês (`monthly_goals`). O mês atual só conta depois de batido. |
| | Inadimplência sobre o faturado | até 10% | Vencido das 6 fontes (`getFinanceSummary`) ÷ (vencido + recebido nos meses do trimestre). |
| | Leads que viraram contrato | 25% ou mais | Leads criados no trimestre com status fechada/convertido ÷ leads do trimestre (sem newsletter). |
| Zero risco de prazo | Prazos vencidos sem baixa | 0 | Prazos (`deadlines`) pendentes com data já passada. Contagem de agora. |
| | Dias da contratação ao protocolo | até 15 | Mediana de dias entre o cadastro do caso e o 1º evento "etapa_protocolado", nos protocolados do trimestre. Caso cadastrado depois do protocolo fica fora. |
| | Peças atrasadas na produção | 0 | A mesma conta do painel Produção (`pecasAtrasadasSql`, mais de 10 dias efetivos antes do protocolo). Contagem de agora. |
| Cliente bem atendido | Atendimentos no WhatsApp respondidos em até 30 min | 90% ou mais | Atendimento = 1ª mensagem do contato, ou a que chega depois de 4h sem conversa naquele número, aberto de segunda a sexta, das 8h às 18h (Brasília). Conta como no prazo se uma pessoa da equipe respondeu em até 30 min; sem resposta conta como fora. Ficam fora: grupos, as conversas da equipe (números do assistente) e as de parceiros (etiqueta "Parceiro"). Avisos automáticos, o assistente do CRM e os agentes não contam como resposta (`sent_by`). O detalhe mostra também a mediana em minutos. |
| | Novos leads vindos de indicação | 30% ou mais | Leads do trimestre com origem "Indicação" ÷ leads do trimestre. |

**Situação:** verde = atingido; amarelo = 70% do caminho ou mais; vermelho = abaixo disso; cinza = sem dados. Para metas "menor é melhor" com meta zero, cada item acima de zero tira 25 pontos (1 = amarelo, 3 = vermelho).

**Por que "prazos vencidos sem baixa" e não "% de prazos cumpridos":** em 30/11/2026 quase nenhum prazo recebia baixa (8 vencidos continuavam pendentes), então a porcentagem sairia errada. Os 8 receberam baixa em lote a pedido da Jessica, para a medição começar do zero (anotação em `cumprido_evidencia`; cópia em `/root/backups/deadlines-baixa-lote-20261130.tsv` na VPS).

**Código:** regra pura `src/services/okrTrimestre.ts` (testes em `tests/okrTrimestre.test.mjs`), banco `src/services/okrTrimestreMysql.ts`, rota `GET /api/dashboards/okr?trimestre=2026-T4` e `PUT /api/dashboards/okr/meta` (`src/routes/dashboards/okr.ts`), tela `public/okr.js`. Metas ajustadas na tabela `okr_metas` (migration 197).

## Painel da TV do escritório (desde 19/11/2026)

Endereço: **crm.advogadaleticiabarros.com.br/tv**. Página à parte do CRM, feita para ficar aberta numa TV do escritório e ser usada só com o controle remoto. Só mostra; não muda nada no sistema.

**Link curto para digitar na TV:** **is.gd/tvleticia** (leva a `/tv`; criado no encurtador is.gd em 19/11/2026, sem conta, não dá para editar nem apagar). Sozinho, o link não mostra nada: a TV precisa estar liberada.

**Como ligar na TV (sem login na TV, desde 19/11/2026):** abra o navegador da TV e digite o link curto. A TV mostra **"Liberar esta TV"** com um código de 6 números e um código QR. No celular já logado no CRM, aponte a câmera para o QR (ou abra `/tv/liberar` e digite o código), confira o nome da TV e toque em **Liberar a TV**. Em segundos a TV abre o painel e não pede mais nada. O código vale 10 minutos (depois a TV mostra outro). Na mesma tela do celular ficam as **TVs liberadas**, com o botão **Desligar** (a TV volta a pedir código). A TV vê o painel como a pessoa que liberou: se essa pessoa for desativada ou perder o acesso ao WhatsApp, a TV para de funcionar e é preciso liberar de novo. A TV só consegue ler o painel (nenhuma ação). O banco guarda só o hash da chave da TV (tabela `tv_aparelhos`, migration 187).

**Os 5 painéis** (teclas 1 a 5; botões coloridos vermelho/verde/amarelo/azul = 1 a 4):

| Painel | O que mostra |
|---|---|
| **1 · Painel geral** | Três colunas: agentes trabalhando agora (e quem está com erro), conversas do WhatsApp esperando resposta e o que precisa de atenção hoje, com a saúde do sistema. OK numa coluna abre o painel dela. |
| **2 · Sala dos agentes** (desde 19/11/2026) | O "playground": uma sala por setor e o gabinete da Dra., com cada agente como bonequinho na mesa dele. Trabalhando = digita com a tela acesa e mostra num balão o que fez; em pausa = passeia pela sala e vai ao café; com erro = "!" vermelho e tela vermelha; desligado = cochila ("z z"). Envelopes voam das mesas até a Dra., e o número da mesa dela é o que está esperando a conferência. OK num agente abre a ficha. Versão própria da TV (a sala do CRM usa JavaScript novo demais para o navegador da TV). |
| **3 · Escritório virtual** | A sala com todos os agentes, a cor do setor na borda e o status (verde pulsando = trabalhando agora; amarelo = em pausa; vermelho = com erro; cinza = desligado), o que cada um fez por último e há quanto tempo. No alto, a mesa da Dra. (itens esperando conferência). OK num agente abre a ficha com a descrição, os números e o histórico. |
| **4 · WhatsApp** | Conexão, recebidas e enviadas hoje, conversas esperando resposta (a mais antiga primeiro, com o tempo de espera em verde/amarelo/vermelho), maior espera, mensagens para aprovar e o movimento recente. Alerta se o WhatsApp cair ou se não chegar mensagem há mais de 6h em horário comercial. |
| **5 · Hoje** | A mesma lista do "Hoje" do CRM (prazos, audiências, conversas, parcelas…) e a saúde do sistema, com o "como resolver" do que estiver com problema. OK num item mostra o detalhe. |

**Controle remoto:** setas navegam; OK abre; Voltar (ou 0) abre e fecha o menu; canal +/− passa de painel; play/pausa liga ou desliga a rotação. O menu ("O que você quer ver?") escolhe o painel e tem os ajustes: rotação automática, modo discreto, atualizar agora (recarrega a página inteira) e tela cheia. Funciona com as teclas de TVs LG (webOS) e Samsung (Tizen), com o mouse do controle e com teclado.

**Tela cheia e sons (desde 19/11/2026):** ao ligar, a TV mostra "Aperte OK para começar"; esse primeiro toque liga a tela cheia e os sons (o navegador só permite os dois depois de uma tecla). Depois da recarga das 4h, é preciso apertar OK de novo.

**Avisos com som:** a cada 30 segundos a TV pergunta ao CRM o que aconteceu (`GET /api/tv/avisos`) e mostra um aviso grande no canto direito por 15 segundos, com um som para cada tipo. Os sons são gerados pela própria página e só tocam das 7h às 21h; o menu tem "Sons de aviso" (liga/desliga) e "Testar os sons". Os últimos avisos ficam listados no painel Hoje. Nomes sempre discretos.

| Aviso | Quando | Som |
|---|---|---|
| Mensagem urgente para aprovar | um agente deixou rascunho marcado como urgente | campainha |
| Audiência às HH:MM | falta 30 minutos (sem o título do evento) | campainha |
| Agente com erro | uma rotina do agente falhou (um aviso por agente) | bipe grave |
| WhatsApp caiu / voltou | a conexão mudou | bipe grave / plim |
| Processo protocolado! | evento "etapa_protocolado" no caso | comemoração |
| Conversa esperando há 30 min | a última mensagem é do contato e completou 30 min sem resposta | plim-plim |
| Agente pede aprovação | rascunhos novos em Mensagens para aprovar (agrupados por agente) | campainha |
| Prazos novos para conferir | a Dra. Paula detectou prazo novo | campainha |

Se a TV ficou desligada, ela só olha os últimos 10 minutos, para não tocar tudo de uma vez.

**Rotação automática:** se ligada, troca de painel a cada 30 segundos. Ao mexer no controle, a rotação espera 3 minutos. Janela aberta sem uso fecha sozinha em 4 minutos.

**Modo discreto do WhatsApp (padrão):** a TV fica à vista de clientes, então o painel mostra só o primeiro nome e a inicial do sobrenome, sem o texto das mensagens. OK no botão do painel mostra nomes completos e o começo da mensagem por 2 minutos e volta ao discreto sozinho. O telefone nunca vai para a TV.

**Atualização:** agentes e WhatsApp a cada 30 segundos; "Hoje" a cada 2 minutos; a TV confere a cada 5 minutos se saiu versão nova do painel e recarrega sozinha (sem menu aberto); além disso recarrega uma vez por dia, às 4h (pega a versão nova do CRM; recarregar sai da tela cheia, por isso não durante o dia). Sem internet, aparece o aviso "Sem conexão com o CRM" e os últimos dados continuam na tela.

**Código:** `public/tv.html` e `public/tv.js` (JavaScript sem recursos novos, para navegador de TV antigo); dados de `GET /api/escritorio`, `GET /api/escritorio/agente/:id`, `GET /api/hoje` e `GET /api/tv/whatsapp` (`src/routes/tv.ts`, regras em `src/services/painelTv.ts`, testes em `tests/painelTv.test.mjs`). Liberação por código: `src/services/tvAparelhos.ts` (regras, testes em `tests/tvAparelhos.test.mjs`), `src/services/tvAparelhosMysql.ts`, `src/routes/tvAparelhos.ts` (`POST /api/public/tv/parear` e `/situacao`, públicas; `/api/tv-aparelhos` para a equipe; chave da TV no cabeçalho `X-TV-Chave`, só GET em `/api/tv`), páginas `public/tv-liberar.html`/`.js`.

## Resumo do dia (desde 10/12/2026)

Janela que abre sozinha na **primeira entrada do dia** no CRM (por pessoa, em cada aparelho), por cima da tela inicial. Pedido da Jessica: "ao abrir o CRM, uma janela organizada com as demandas mais importantes do dia e, se ganhamos algo, um cabeçalho sobre o caso dando os parabéns".

- **Parabéns (só a Dra. e a Jessica, perfis advogado e admin):** cada sentença ou acórdão **favorável ou parcialmente favorável** lido pelo Leitor de decisões (`decisao_leituras`) nos **últimos 7 dias** e ainda não visto pela pessoa. A folha mostra o juízo, a frase "A sentença no caso X × Y saiu a nosso favor", o que ganhamos (itens a, b, c), valor da condenação e sucumbência, e o carimbo **PROCEDENTE** (ou **PROCEDENTE EM PARTE**). Na parcial aparece **só o que ganhamos**, nunca o que perdemos. Mais de uma vitória: setas "1 de N decisões". Cada vitória vista fica registrada (`decisao_vitorias_vistas`) e não volta no dia seguinte.
- **O que pede atenção hoje:** até 5 itens da mesma lista da tela Hoje (sem recalcular nada), em "Não pode passar de hoje" (prazos de hoje e cada audiência com o horário) e "Nos próximos dias". Itens de rotina ficam só na tela Hoje ("Ver mais N pendências").
- **Sem nada urgente e sem vitória**, a janela não abre.
- **Reabrir:** botão de resumo (ícone de folha) no topo, ao lado do sino; mantém as vitórias do dia.
- **Código:** regras em `src/services/resumoDoDia.ts` (testes em `tests/resumoDoDia.test.mjs`); rotas `GET /api/hoje/resumo` e `POST /api/hoje/resumo/vistas` em `src/routes/hoje.ts`; tela em `public/resumoDia.js` (estilos `.rd-*` em `styles.css`). Uma chamada só, sem IA.

## Produtividade: tempo trabalhado e atividades (desde 17/12/2026)
Pedido da Jessica: um contador de atividades e de tempo trabalhado, com um painel de produtividade.

**Decisões dela:**
- a contagem é automática, com ajuste manual;
- cada pessoa vê o próprio painel;
- a administração vê todos.

**Como o tempo é contado** (regras em `src/services/atividades.ts`, gravação em `atividadesMysql.ts`, tabelas na migration 200):
- **Minuto ativo:** todo minuto em que a pessoa grava algo no CRM ou usa o Claude, mais o sinal da tela. O sinal da tela (`public/produtividade.js`) só sai com a aba visível e mouse, teclado ou toque nos últimos 2 minutos. Aba esquecida aberta não conta.
- **Pausas:** até 10 minutos entre dois minutos ativos contam (ler, pensar, redigir). Pausa maior fecha o bloco.
- **Tempo por caso:** cada minuto vai para o caso mexido por último no bloco.
- **Ajuste manual:** "Lançar tempo fora do CRM", ou pelo Claude com `crm_lancar_tempo`. Serve para audiência, reunião, diligência, atendimento, deslocamento e estudo.
- **Quem é medido:** só a equipe interna (admin, advogado, estagiário, staff, comercial). Parceiro e cliente não.

**Atividade:** cada gravação na API vira um tipo jurídico: peça, prazo, esteira, documento, tarefa, atendimento, cadastro, andamento, agenda, financeiro, dativo, comercial, pesquisa ou controladoria. Consulta não conta. A rota é guardada sem números.

**Indicadores:**
- tempo total e média por dia trabalhado;
- jornada de cada dia, com início e fim;
- origem do tempo: CRM, Claude ou lançado à mão;
- % do tempo em casos e tempo por caso;
- atividades por tipo, peças e % feito pelo Claude;
- prazos cumpridos no prazo e vencidos em aberto;
- atividades por hora.

**Só a administração vê:**
- a tabela da equipe;
- o desempenho de cada ferramenta do Claude: chamadas, erros, mediana e tempo abaixo do qual ficam 95% das chamadas. Acima de 2 s, a ferramenta aparece como lenta.

**Relação com a Controladoria → Equipe:** a Controladoria conta movimentos do mês a partir do histórico. O painel Produtividade é a fonte do tempo trabalhado.

**Transparência (LGPD):** a equipe precisa ser avisada por escrito de que a atividade no CRM e no Claude é medida, para quê e quem vê.

## FAQ

**Por que o valor da aba Inadimplência é menor que o KPI "Inadimplência" do Cockpit?** Por design, não por bug: o KPI soma tudo que o escritório tem a receber e está vencido (6 fontes); a aba é só a fila de cobrança acionável de parcelas de cliente (a única fonte onde dá pra renegociar/escalar cobrança). Ver [Cobrança e parcelas](08-cobranca.md#inadimplência-e-renegociação).

**"Resolver" no Cockpit apaga o item de vez?** Depende do tipo: em "Movimentações a verificar", sim, desde 22/09/2026. Em prazo/intimação/agenda, não — some só até meia-noite (horário de Brasília) e volta se a causa raiz não for tratada de verdade na tela de origem (isso é intencional: esses já têm um fluxo de resolução real em outro lugar).

## Links relacionados
- [Cobrança e parcelas](08-cobranca.md) — telas de Financeiro que os KPIs do Cockpit abrem
- [Leads e comercial](02-leads.md) — funil que "Propostas em análise" abre
- [Monitoramento automático](10-monitoramento.md) — origem das "Movimentações a verificar"
- [Runbook](14-runbook.md) — o bug de roteamento corrigido em 22/09/2026

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 22/09/2026 | Claude | Criação do documento — auditoria completa dos 8 painéis a pedido da Dra. Letícia, depois do bug do KPI de Inadimplência |
| 22/09/2026 | Claude | Resolvidos 5 dos 7 achados: Inadimplência unificada (3 das 4 contas), Movimentações a verificar fecham de vez, Processual/Agenda ganham as listas que já eram calculadas, "Total a protocolar"/"Peças pendentes" compartilham a mesma consulta |
| 07/10/2026 | Claude | Novo painel **Resultados** ("Resultado por processo"): taxa de sucesso, % obtido, honorários por caso e provisão |
| 19/11/2026 | Claude | Novo **Painel da TV** (`/tv`): painel geral, escritório virtual, WhatsApp (modo discreto) e hoje, usado pelo controle remoto, com menu e rotação automática |
| 19/11/2026 | Claude | Link curto **is.gd/tvleticia** e volta automática para o painel depois de entrar no CRM pela TV |
| 19/11/2026 | Claude | Tela cheia no primeiro toque e **avisos com som** (protocolado, aprovação, urgente, prazo, conversa esperando, erro de agente, audiência, WhatsApp caiu); recarga diária às 4h |
| 19/11/2026 | Claude | **TV sem login**: liberada por código de 6 números/QR pelo celular logado (`/tv/liberar`), com lista e botão Desligar |
| 19/11/2026 | Claude | Painel **2 · Sala dos agentes** (playground animado); os outros passaram a 3, 4 e 5; Voltar do controle não sai mais do painel |
| 30/11/2026 | Claude | Novo painel **Metas (OKR)**: 3 objetivos e 8 resultados-chave do trimestre (o do WhatsApp é a % de atendimentos respondidos em até 30 min), com meta ajustável pelo administrador; "peças atrasadas" passa a vir de uma consulta só (`pecasAtrasadasSql`), usada também pela Produção |
| 17/12/2026 | Claude | Nova aba **Produtividade**: tempo trabalhado contado sozinho (CRM, Claude e sinal da tela com mouse ou teclado), ajuste manual, atividades por tipo, prazos no prazo, tempo por caso, visão da equipe e desempenho das ferramentas do Claude (admin) |
| 10/12/2026 | Claude | **Resumo do dia**: janela na primeira entrada do dia com as demandas mais importantes e, para a Dra. e a Jessica, os parabéns por decisão favorável (folha da sentença com carimbo PROCEDENTE; parcial mostra só o que ganhamos) |

---
◀ [Fluxograma do sistema](00b-fluxograma.md) · [Visão geral](00-visao-geral.md) · Próximo: [Clientes e cadastro](01-clientes.md) ▶
