# 08 · Cobrança e parcelas

**Área:** Financeiro · **Autor:** Claude (levantado do código-fonte) · **Última atualização:** 03/09/2026 · **Versão:** 1.0 · **Status:** publicado · **Responsável:** Dra. Letícia Barros (dono do produto) · **Revisão:** atualizar sempre que o módulo mudar de comportamento

## TL;DR

Parcelamento automático, cobrança por Pix/cartão (Asaas) com baixa automática via webhook, conciliação bancária por importação de extrato OFX, projeção de caixa 30/60/90 dias e DRE separando negócio de despesa pessoal. Toda alteração de valor gera log de auditoria financeira.

## Contexto

Consulte pra entender como uma parcela é calculada, como a conciliação bancária decide se um crédito bate com uma cobrança, ou o que entra na projeção/DRE.

## Receitas e parcelas

Uma receita pode ser dividida em parcelas automaticamente: informa quantas parcelas e o intervalo entre elas (padrão 30 dias), o sistema calcula o valor de cada uma e as datas de vencimento sozinho. Cada alteração de valor, juros ou desconto numa parcela recalcula o valor final e fica registrada num **log de auditoria financeira** — quem mudou, quando e o valor antes/depois.

## Baixa (registrar recebimento)

Dar baixa numa parcela registra data de pagamento, valor efetivamente recebido, método e comprovante.

## Pix e cartão (Asaas)

Integração com o Asaas permite gerar cobrança por Pix/cartão e conciliar o recebimento automaticamente via webhook — quando o cliente paga, a parcela é baixada sozinha, sem precisar checar manualmente.

## Conciliação bancária

Dá pra importar o extrato do banco (arquivo OFX, exportado direto no site do banco) e o sistema casa cada crédito recebido com uma parcela: se já tinha baixa registrada perto da mesma data, marca como **conferido**; se achou uma parcela pendente com o mesmo valor, marca como **sugestão** de baixa esquecida; o que sobra fica listado como **sem correspondência**, pra revisão manual.

## Meta do mês

A Visão Geral mostra uma barra de progresso "Meta do mês" (recebido × meta, %, contratos fechados no mês) — vem de `GET /api/goals/current` (`src/services/goalsService.ts`), o mesmo motor usado pelo briefing matinal. A meta **sobe 10% sozinha** no mês seguinte sempre que a meta do mês anterior é batida (regime de caixa — conta o que foi *recebido*, não o que foi contratado); se você editar a meta manualmente em Configurações, isso é respeitado (`source='manual'`) até o próximo mês recalcular. Editar a meta em Configurações atualiza as duas fontes ao mesmo tempo (desde 22/09/2026 — antes só atualizava `office_settings`, e a Visão Geral e o briefing podiam mostrar percentuais diferentes pro mesmo dia).

## Painel de destaque (Financeiro → Visão geral)

O topo da tela mostra 4 números grandes, de relance, sem precisar rolar: **resultado do mês** (já realizado), **previsão fechada do mês**, **a receber nos próximos 30 dias** e **projeção acumulada de 90 dias**. Adicionado 04/09/2026 — os dados já existiam espalhados em blocos de KPI mais abaixo na mesma tela; isso só resume os 4 que mais importam pra decisão do dia a dia, antes de qualquer outro detalhe.

## Recebi um pagamento (desde 02/10/2026)

Atalho para lançar dinheiro que **já entrou**, em um passo: botão **+ Registrar → Recebi um pagamento** (quem pagou, valor, data, forma, referente a, comprovante opcional) ou, na conversa do WhatsApp, o botão **💸 É comprovante? Registrar** em cada foto/PDF recebido de um contato — a IA lê valor e data do comprovante e o cliente vem do telefone; você confere e registra. Vira receita + parcela **pagas** (aparece em Visão geral, relatórios e previsão) e o comprovante vai para Documentos do cliente (pasta Financeiro). Rota `POST /api/receitas/recebimento`; regras em `src/services/recebimentoRegras.ts` (testadas).

Motivo: em 02/10/2026 o financeiro tinha 0 lançamentos nos últimos 30 dias — os recebimentos não estavam sendo anotados no CRM.

## Acordos a registrar (desde 02/10/2026)

O sistema passou a ler acordo nas movimentações dos processos: "Homologação de Transação", "homologado acordo", "HOMOLOGO o acordo", "sentença homologatória de acordo", conciliação homologada (→ **homologado**) e "petição/termo de acordo", "as partes celebraram acordo" (→ **juntado**). Não confunde com "Homologação de Decisão de Juiz Leigo" (sentença) nem com "sem acordo"/conciliação infrutífera.

- Cada processo com acordo entra uma vez na fila **Financeiro → Acordos → 🤝 Acordos a registrar** e avisa a equipe no sino (com som).
- **Registrar** abre o cadastro rápido: cliente (quem você representa), parte contrária, valor total, entrada, nº de parcelas, 1º vencimento, % de honorários (30% sugerido), sucumbência e onde cai o dinheiro (direto ao cliente ou via escritório, gerando repasse). Entra como *Homologado* (ou *Proposto* se só foi juntado) e lança honorários/repasses no financeiro como o cadastro completo.
- **Não é acordo** tira o processo da fila. **Procurar nos processos** revarre os últimos 180 dias.
- Varredura inicial feita em 02/10/2026 (script `varrerAcordosDetectados`).

Regras em `src/services/deteccaoAcordo.ts` (testadas); fila em `acordosDetectados.ts`, tabela `acordos_detectados`.

## Previsão realista do mês (desde 30/09/2026)

Cartão em *Financeiro → Visão geral*, logo abaixo da meta:

- **Deve entrar até o fim do mês** = já recebido + (a receber no mês × taxa de recebimento). A taxa é quanto do valor que venceu nos últimos 90 dias (parcelas de clientes e de receitas) foi de fato pago — se nada venceu ainda, conta 100%.
- **Se todos pagarem** = cenário otimista (tudo que está previsto no mês).
- **Novos contratos (ponderado)** = propostas enviadas/em negociação × chance de fechar: a *Prob. fechamento (%)* do lead quando preenchida; senão, a taxa de aceite das propostas decididas nos últimos 6 meses (30% se ainda não há histórico). Fica fora da previsão do mês porque proposta aceita não vira caixa na hora.

Endpoint `GET /api/dashboards/financeiro/previsao-ponderada`; regras em `src/services/previsaoPonderada.ts` (testadas).

## Projeção de fluxo de caixa (30/60/90 dias)

Junta entradas previstas de todas as frentes — parcelas normais, avulsos, dativas, correspondente, honorários de êxito — menos saídas previstas (despesas e repasses) — numa projeção de 30, 60 e 90 dias.

## DRE (resultado do mês/ano)

Receita menos despesa, separado por mês e por ano — a despesa soma tanto lançamentos financeiros quanto a tela de Contas a Pagar, sempre filtrando só o que é **do escritório** (o sistema também guarda despesa pessoal/familiar à parte, e não deixa ela entrar na conta do negócio).

## Inadimplência e renegociação

O sistema calcula inadimplência automaticamente e permite renegociar uma parcela em atraso (gerando novas condições) sem perder o histórico da original.

**Duas coisas diferentes com o mesmo nome (desde 22/09/2026 unificadas onde faziam sentido):**
- **"Inadimplência" (número, no Cockpit e no topo do Financeiro)** — total vencido somando as 6 fontes de receita do escritório (clientes/contratos, parcelas de proposta, dativo, correspondente, parcerias, êxitos). Vem de `getFinanceSummary()`, uma função só, usada nos dois lugares — antes cada tela calculava por conta própria e podiam divergir.
- **Aba "Inadimplência" (fila de cobrança acionável)** — só parcelas de **cliente** (`parcelas`), porque é a única fonte onde faz sentido "renegociar", escalar pra cobrança jurídica ou marcar tentativa de contato. Dativo, correspondente e parcerias entram no número total acima, mas não têm fila de cobrança própria — são recebíveis de outra natureza (Estado, terceiros), sem esse fluxo de negociação com cliente. Essa fila recalcula sozinha todo dia às 6h50 (antes só atualizava quando alguém clicava "Recalcular agora").

## A Receber: filtro do mês ou período (desde 07/10/2026)

Em **Financeiro › A Receber — todas as frentes** há o campo **Mês** (os últimos 12 meses, o mês atual e os próximos 6), além de **De/Até** para um período livre. Escolher o mês preenche De/Até; mexer em De/Até vira "Período personalizado".

**Qual data conta no período:**
- o que já foi **recebido** conta pela **data em que o dinheiro entrou**. Ex.: alvará que vencia em setembro e caiu em 02/10 entra em outubro;
- o que está **a receber** conta pelo **vencimento**;
- item sem data só aparece em "Todo o período", **menos o dativo disponível para recebimento** (abaixo), que aparece em qualquer mês até a baixa.

**Dativo no A Receber (desde 16/11/2026):** a nomeação dativa só entra no financeiro quando **sai na lista de pagamento da Sefaz** (etapa "Na lista da Sefaz — disponível para saque", ver [Dativo](05-dativo.md)). Antes disso (certidão, protocolo, deferimento) não é caixa. Na lista ela aparece como **"disponível para recebimento"**, **sem data** e nunca vencida, com o valor arbitrado (ou o estimado), e fica **acumulada**: aparece em todo mês escolhido até alguém sacar no banco e clicar em **Receber** (a demanda vira "Recebida" e o recebimento passa a contar pela data da baixa). O card **"Disponível para recebimento (dativo)"** soma o que está esperando saque. Recebimento previsto lançado à mão numa demanda que ainda não está na lista também fica de fora. O fluxo de caixa mensal não mostra esses valores, porque não têm data.

**Os quatro cards do topo** (Total programado, Já recebido, A receber, Vencido) passam a seguir o **período, a origem e a busca** e mostram o período no título. A **situação** (A receber / Recebidos / Vencidos) filtra só a lista, porque os próprios cards já separam essas situações. Antes, os cards eram sempre de todos os tempos.

O filtro roda no servidor: `GET /api/financial/a-receber?mes=AAAA-MM` (ou `de`/`ate`), `status`, `fonte`, `busca`. Regras em `src/services/aReceberFiltro.ts` (testes em `tests/aReceberFiltro.test.mjs`).

## A Receber: o que é seu e o que é da parceira (desde 07/10/2026)

Pedido: "provisão correta do que é meu e do que não será meu". Em caso de **parceria** (ex.: Infinity Law), o dinheiro dos honorários entra na sua conta, mas parte dele é da parceira e vai para Repasses. Agora:
- cada linha do A Receber mostra o **Processo** e, quando é parceria, a coluna **Valor mostra só a sua parte** (pedido de 07/10/2026: "aparecer apenas o que é meu de direito"); embaixo, em letra menor: "só a sua parte · total R$ X (INFINITY LAW R$ Y)". Ex.: RPV da Kaylane, 30% = R$ 3.997,04 → aparece **R$ 1.998,52**. O **recibo** continua com o valor total, porque é o que o cliente paga;
- os cards mostram **o que é seu** (Programado, Já recebido, A receber, Vencido — seu), com o total e a parte da parceira em letra menor, e um card **"Da parceira (a repassar)"**;
- regra (`separarParceiro`, `src/services/aReceberFiltro.ts`): êxito/honorários → `partner_split_percent` da parceira (Infinity: 50% dos 30% = 15% para cada); sucumbência → `sucumbencia_split_percent`; **entrada** da parceria fica inteira com o escritório (Infinity: `entry_split` = 0);
- o painel **Resultados** (Dashboard) também passou a somar só a sua parte nos honorários recebidos/a receber, e passou a incluir RPV/alvará.

O processo de cada linha vem do caso ligado ao lançamento (ou ao acordo), à parcela, à RPV/alvará, ao dativo ou ao correspondente.

## Baixa: uma regra só, para as telas e para o assistente (desde 08/10/2026)

A baixa de lançamento (`financial_records`), de parcela de proposta (`installments`, com recibo por e-mail) e de parcela de contrato (`parcelas`) agora é feita sempre por `src/services/baixaAReceber.ts`. No contrato, a baixa registra o recebimento, recalcula a receita, resolve a inadimplência e grava a auditoria. As rotas `PATCH /api/financial/:id/pay`, `PATCH /api/financial/installments/:id/pay` e `POST /api/parcelas/:id/pagar` chamam essa função. O assistente do WhatsApp também chama, quando você responde "sim" a um comprovante de cliente (ver [03-whatsapp](03-whatsapp.md)).

Única diferença em relação a antes: dar baixa em algo **já pago** não muda mais a data de pagamento. Antes, reabria a data com "agora".

Também passaram a ser serviços compartilhados, sem mudar a lógica:
- a montagem do A Receber (`src/services/aReceberMontar.ts`, `montarAReceber`);
- o "Recebi um pagamento" (`src/services/recebimentoCliente.ts`).

O assistente do WhatsApp usa os dois em "quanto tenho a receber?" e "recebi 500 da Fulana".

## Aviso de acordos a vencer (desde 09/10/2026)

Pedido: "me informe sempre 2 dias antes, 1 dia antes e no dia que um acordo está para vencer, para que eu fique de olho no pagamento". Todo dia às **8h** chega no WhatsApp da Dra. Letícia (44) 99101-1402 uma mensagem "🤝 Acordos para ficar de olho no pagamento" com:
- as parcelas de acordo que vencem **hoje**, **amanhã** e **em 2 dias**;
- as que **venceram nos últimos 7 dias e ainda não foram baixadas**.

Cada linha mostra o cliente, a empresa, o nº da parcela e os honorários daquela data (contratuais e sucumbenciais somados). Quando não há nada perto de vencer, nenhuma mensagem é enviada. É uma mensagem por dia (`sent_reminders`, chave `acordo_aviso_AAAA-MM-DD`). Para trocar o número, mude `office_settings.acordo_aviso_numeros`.

As parcelas vêm de `financial_records` ligados a `agreements`, as mesmas do A Receber. Os textos ficam em `montarAvisoAcordos` (`src/services/assistenteRegras.ts`) e o envio em `avisarAcordosAVencer` (`assistenteWhatsappMysql.ts`), no cron `acordos:aviso-vencimento`.

## Prestação de contas do acordo (desde 14/10/2026)

Em **Acordo → Repasses ao cliente**, o botão de cada parcela pendente agora se chama **"Recebi e repassei"**. Ao clicar:
1. a parcela fica marcada como repassada;
2. abre a **Prestação de contas** com o texto padrão, já formatado para o WhatsApp:
   - número do processo e vara;
   - resumo do acordo: total, honorários com o percentual e total líquido;
   - a parcela do momento: recebido, honorários, repassado e Pix;
   - o **cronograma completo** do acordo, com ✅ nas parcelas já repassadas;
   - quanto já foi repassado e quanto falta (ou "acordo quitado").
3. Os campos **Pix** e **Banco** entram no texto. O Pix já vem com o telefone do cliente.
4. O texto pode ser editado. **Copiar texto** copia; o botão **Enviar prestação de contas…** manda direto ao WhatsApp do cliente.

Parcelas já repassadas têm o botão **Prestação de contas**, para gerar o texto de novo. Texto em `src/services/prestacaoContas.ts` (testes em `tests/prestacaoContas.test.mjs`); API `GET /api/acordos/repasses/:id/prestacao` e `POST …/prestacao/enviar`.

## Vencimentos no WhatsApp do escritório e cobrança só com autorização (desde 17/11/2026)

Pedido: "Não envie cobranças automáticas, quero receber lembretes de vencimentos no WhatsApp, não estamos recebendo, e só pode enviar para o cliente se eu autorizar o envio da cobrança e sempre, sempre calcular os juros atualizados."

- **Encargos sempre pelo contrato de cada cliente** (pedido de 17/11/2026: "sempre calcule de acordo com cada contrato do cliente"). O sistema lê a cláusula de atraso do contrato do cliente (tabela `contracts`: assinado antes de enviado para assinatura; com valor igual ao da receita; depois o mais recente) e aplica o que estiver escrito: **multa moratória**, **juros ao mês** e **IPCA** quando previsto. A multa de falta à audiência (20% da causa) nunca entra. Contrato sem cláusula de atraso ou cliente sem contrato = **sem encargos**, e o aviso e o rascunho avisam para conferir. Nos 13 contratos de 17/11/2026, 12 preveem multa de 2%, juros de 1% a.m. e IPCA; o nº 1 não tem cláusula de atraso.
- **Como calcula (pro rata die):** (1) correção pelo IPCA do Banco Central (série 433, a mesma tabela `indices_economicos` da planilha do Calculista): cada dia de atraso aplica (1 + IPCA do mês)^(1/dias do mês); mês ainda não divulgado usa o último IPCA publicado; deflação não reduz o valor; (2) multa sobre o valor corrigido; (3) juros simples sobre o valor corrigido × dias/30. Exemplo (Sandra, 17/11/2026): R$ 566,66 + IPCA R$ 0,03 + multa R$ 11,33 + juros R$ 0,19 = **R$ 578,21**. Se o Banco Central não responder, a correção fica de fora e a mensagem diz isso.
- **Aviso ao escritório:** todo dia às **8h** (nova tentativa às 12h, se o WhatsApp estiver desconectado) chega no número de `destinoWhatsappPessoal` (hoje o da Jessica; troca em `office_settings.whatsapp_pessoal_destino`) a mensagem "💰 Vencimentos", com:
  - **Vencidas**, já com o valor de hoje e a regra do contrato ao lado;
  - **Vencem hoje**;
  - **Próximos 3 dias**.
  Entram lançamentos de receita, parcelas de proposta e parcelas de contrato.
- **Cobrança ao cliente:** para cada vencida de cliente com telefone, o sistema prepara uma mensagem em **Escritório virtual → Mensagens para aprovar** (agente "Cobrança"), com a parcela, a correção, a multa, os juros e o total do dia. Enquanto estiver pendente, o texto é **recalculado todo dia**. Só sai quando alguém da equipe envia; se for descartada, não volta.
- **Portal do cliente:** o valor atualizado e o Pix da parcela vencida usam a mesma regra do contrato. Os campos "Multa por atraso" e "Juros ao mês" saíram de Configurações.
- **Desligado:** a régua automática de cobrança por e-mail (D-3, D0, D+3, D+7) e a cobrança automática pela fila de WhatsApp. A fila automática ignora qualquer item de contexto `cobranca`.
- Código: `src/services/encargosContrato.ts` (`lerClausulaAtraso`, `calcularEncargos`, `escolherContrato`, `regraDoCliente`, `serieIpca`) e `src/services/vencimentosEscritorio.ts`; job `financeiro:vencimentos-escritorio`; testes em `tests/encargosContrato.test.mjs` e `tests/vencimentosEscritorio.test.mjs`.

## O que conta no resultado: regra única do caixa (desde 12/12/2026)

Pedido: "todo o meu financeiro está errado [...] observe de onde vem todas as entradas e faça da forma correta". Na auditoria, cada tela filtrava de um jeito e o mesmo dinheiro entrava duas vezes. Em agosto de 2026, a despesa da empresa aparecia como **R$ 23.450,01**; a real é **R$ 5.892,00**.

**Onde nasce cada dinheiro (fonte da verdade):**

| Dinheiro | Onde é lançado |
|---|---|
| Honorários de contrato | Receitas e parcelas (contrato assinado) |
| Parcelas de proposta | `installments` (proposta aceita) |
| Entrada e êxito da parceria, acordo, sucumbência, avulsos | Lançamentos (`financial_records`) |
| RPV, precatório e alvará | Êxitos (`case_awards`) |
| Dativo | Recebimentos do dativo (só quando sai na lista da Sefaz) |
| Correspondente | Audiências de correspondente |
| Contas da empresa e da casa | Contas a Pagar (`cashflow_entries`, separadas por empresa/pessoal) |
| Repasse à parceira | Repasses |
| Extrato do Nubank | **Só para conferir** o que já está lançado acima |

**Regra do extrato** (`src/services/regrasCaixa.ts`, `caixaConta()`, usada em todas as telas):
- transferência para a reserva (RDB) nunca conta: o dinheiro só muda de bolso;
- crédito do extrato na empresa não conta, porque o recebimento já está lançado no CRM;
- pagamento de fatura de cartão no extrato não conta, porque a fatura já é lançada em Contas a Pagar;
- repasse ao cliente de acordo não conta: é dinheiro do cliente, que também não entra como receita;
- o resto do extrato conta (gasto do dia a dia, estorno pessoal, correspondente contratado).

**Também corrigido:**
- **Fluxo de caixa:** ganhou a escolha "Só o escritório / Só pessoal / Tudo junto" (abre no escritório); não soma mais o honorário do acordo de novo, pois já vem dos lançamentos de cada vencimento; e tira cancelados do previsto.
- **Rentabilidade por cliente/caso:** também não soma mais o acordo duas vezes.
- **Inadimplência e "receita por área":** só contam o que é da empresa, e o dativo segue a regra da lista da Sefaz, igual à Visão geral.
- **Lançamento com situação "vencido":** volta a entrar no total a receber e a pagar.
- **Contrato assinado:** não lança de novo os honorários de uma proposta já aceita, que já gerou parcelas; e contrato sem parcelamento ganha 1 parcela. Antes, sem parcela, o valor não aparecia em nenhum total.

**Parceria:** a Visão geral e o fechamento do mês mostram o valor cheio e descontam o repasse da parceira como saída; o A Receber mostra só a sua parte. As duas contas dão o mesmo saldo.

Para auditar de novo: skill do projeto `auditar-financeiro`.

## Impostos da reforma tributária: CBS/IBS (desde 17/12/2026)

Pedido: "construa tudo, deve ser ligado em todas as áreas do CRM, tudo que envolve recebimentos". Pesquisa e fontes: `docs/pesquisas/2026-12-17-reforma-tributaria-advocacia.md`.

**Os dois CNPJs (decisão da Dra.):** a partir de 2027, a Dra. recebe como **pessoa física com CNPJ técnico** e pela **sociedade individual de advocacia**. O perfil fica em Financeiro → **Impostos (reforma)**; só o administrador edita.
- A sociedade começa sem data de abertura: enquanto isso, tudo fica na pessoa física.
- Informe o CNPJ, a data e o regime quando abrir. Os regimes são: Simples com CBS/IBS no DAS, Simples com CBS/IBS por fora, presumido, pessoa física contribuinte ou nanoempreendedor.

**Como cada recebimento é tratado** (todas as áreas, pela mesma lista do A Receber: contratos, propostas, parceria, acordos, êxito/RPV, sucumbência, dativo e correspondente):
- **Qual CNPJ recebe:** dativo, sucumbência e RPV/alvará/precatório ficam na **pessoa física**, porque saem no CPF dela. O resto vai para a **sociedade** quando o fato gerador cai a partir da abertura; antes disso, fica na pessoa física.
- **Natureza:** sai da origem e da descrição (contratual, êxito, sucumbência, dativo, correspondente, entrada de parceria, acordo, reembolso). Reembolso de despesa do cliente não é base.
- **Quando nasce o imposto (LC 214, art. 10):** no dativo, no pagamento, porque quem paga é a administração pública. Nos demais, o primeiro entre o vencimento e o pagamento.
- **Cálculo:**
  - 2026 é ano de teste (compensável), sem reserva;
  - 2027–2028: CBS 10,4% + IBS 0,1%, com 30% de desconto ⇒ 7,35% sobre o honorário;
  - de 2029 em diante a alíquota é estimada, e o administrador troca quando sair a norma;
  - no Simples com DAS, o imposto vai no DAS e não se reserva à parte;
  - a sucumbência é calculada, mas fica **"à parte"**, até o contador decidir.
- **Correções:** CNPJ, natureza e nº da NFS-e são corrigidos na própria linha e ficam em `fiscal_classificacao`. As tabelas financeiras não mudam.
- **Créditos:** despesas pagas da empresa (regra única do caixa) marcadas "nota com CBS/IBS" abatem o imposto do CNPJ fora do DAS.

**Onde aparece:**
- **A Receber:** cada linha mostra o CNPJ, o CBS/IBS e o aviso "sem NFS-e".
- **Visão geral:** "Imposto a reservar no mês" no painel do topo.
- **Relatório do contador (DRE):** seção "Impostos da reforma" e o resultado depois dos impostos.
- **Aba Impostos:**
  - resumo por CNPJ;
  - calendário fiscal (cancelamento do Simples até 20/12/2026, CNPJ técnico em 01/01/2027, prazo de 60 dias para a sociedade nova optar pelo Simples, fechamento mensal);
  - planilha do contador (CSV);
  - alíquotas;
  - cláusula de tributos para contratos;
  - alerta de lucros acima de R$ 50 mil/mês (Lei 15.270/2025).
- **WhatsApp do escritório:** todo dia 1º às 8h10 chega o resumo do mês anterior (a partir de fev/2027), rotina `financeiro:impostos-mensal`. Nada vai a cliente.

## Fechamento financeiro do mês (desde 21/12/2026)

Pedido da Jessica: o financeiro precisa estar sempre 100% certo e consolidado. Todo mês entram no CRM o **extrato bancário** e as **faturas do cartão** do mês anterior.
- **Dia 1º, às 8h20:** o CRM cria a tarefa "Fechamento financeiro de <mês>: extrato bancário e faturas do cartão" (prioridade alta, para o dia 5) e manda um lembrete no WhatsApp do escritório. A rotina é `financeiro:fechamento-mensal`.
- **Dias 5 e 10:** o lembrete volta só se a tarefa ainda estiver aberta. Concluída a tarefa, os lembretes param.
- O lembrete diz quantas movimentações do extrato daquele mês já estão no CRM. Nada vai a cliente.
- **Como fechar:** salvar o OFX ou PDF do Nubank e as faturas em Downloads e pedir ao Claude "lance o extrato e as faturas do mês". Ele segue a skill `separar-extrato-bancario`: separa o que é da advogada, do cliente e pessoal; confere com o CRM; e mostra a lista do que vai gravar antes de gravar.

Código: `src/services/fechamentoMensalFinanceiro.ts` (testes em `tests/fechamentoMensalFinanceiro.test.mjs`).

### Reserva (Financeiro → Extrato consolidado, desde 21/12/2026)
- Gráfico da evolução do saldo da reserva (RDB da conta Nubank), mês a mês, com as linhas da **meta** e da **supermeta**.
- O extrato só traz aplicações e resgates. O **saldo** vem de pontos informados: R$ 15.000 em 31/12/2025 e o que o app mostra no dia. Entre dois pontos, a curva soma as aplicações, tira os resgates e espalha o rendimento a uma taxa constante. Assim ela passa exatamente pelos saldos informados.
- Pontos cheios são saldos informados; pontos vazios são calculados. Passando o mouse, aparecem o aplicado, o resgatado e o rendimento do mês.
- A administração grava pelo próprio cartão um saldo novo (de preferência todo mês, no fechamento), a meta ou a supermeta. Há uma meta e uma supermeta por vez; a nova substitui a anterior.
- Código: `src/services/reservaService.ts`, rotas `GET/POST /api/bank-statement/reserva`, tabela `reserva_registros` (migration 203). Testes em `tests/reservaEvolucao.test.mjs`.

### Fatura do cartão (Financeiro → Fatura do Cartão)
- Importa o CSV da fatura Nubank (date,title,amount). É só o **detalhe** do que foi comprado; não entra no saldo, porque o pagamento da fatura já é uma saída do extrato.
- Categorias: mercado, farmácia, alimentação, compras online, vestuário, combustível, transporte, viagem, assinaturas, pet, saúde, casa e móveis, lazer, **IA para trabalho (escritório)** e outros.
- **IA para trabalho (escritório)** é a única categoria de escritório no cartão (desde 21/12/2026): Jusbrasil e Claude Code usados no trabalho da Dra. O resto do cartão é gasto pessoal.
- Cada loja tem uma regra (`card_statement_rules`); loja sem regra fica "a revisar" e, ao revisar, dá para salvar a regra.
- Onde achar as faturas: o Nubank manda o CSV por e-mail para a caixa da Dra. ("Extrato da fatura do Cartão Nubank").

Código: `src/services/fiscal/regrasFiscais.ts` (regras, testes em `tests/regrasFiscais.test.mjs`), `src/services/fiscal/fiscalMysql.ts`, `src/routes/fiscal.ts`, `public/impostos.js`. Migration 202. Skill do projeto: `impostos-reforma`.

## FAQ

**A despesa pessoal da família aparece no resultado do escritório?** Não deveria — o sistema guarda despesa pessoal/familiar separada por escopo, e o DRE do escritório filtra só `escopo='empresa'`.

**Preciso importar o extrato toda semana pra conciliação funcionar?** Não é automático — é uma ferramenta sob demanda: você importa o OFX quando quiser conferir, não roda sozinha.

**Renegociar uma parcela apaga a parcela original?** Não — gera novas condições mantendo o histórico da parcela original, pra auditoria.

## Links relacionados
- [Clientes e cadastro](01-clientes.md) — cada parcela pertence a um cliente
- [Repasses e parcerias](09-repasses.md) — saídas que entram na projeção de caixa
- [Dativo](05-dativo.md) — financeiro do dativo é separado deste

## Changelog

| Data | Autor | Mudança |
|---|---|---|
| 22/12/2026 | Claude | Dashboards → Financeiro: entrou/saiu/sobrou, origem, destino, a receber por mês e recebido por área, só do escritório (`graficosGestao.ts`); Fluxo de Caixa ganhou gráfico |
| 21/12/2026 | Claude | **Reserva:** gráfico de evolução do saldo do RDB com meta e supermeta; saídas do extrato de 2026 lançadas e estorno de Pix corrigido na importação |
| 21/12/2026 | Claude | **Fatura do cartão:** categorias novas saúde, casa e móveis, lazer e **IA para trabalho (escritório)** (Jusbrasil, Claude Code); faturas de fev/2026 a jan/2027 importadas |
| 21/12/2026 | Claude | **Fechamento financeiro do mês:** dia 1º cria a tarefa e avisa no WhatsApp do escritório para lançar o extrato bancário e as faturas do cartão; dias 5 e 10 insistem se a tarefa seguir aberta |
| 17/12/2026 | Claude | **Impostos da reforma (CBS/IBS):** dois CNPJs (pessoa física com CNPJ técnico e sociedade individual), imposto a reservar em todo recebimento (A Receber, Visão geral, DRE, aba Impostos), NFS-e por recebimento, créditos das despesas, calendário fiscal, planilha do contador, cláusula de contrato e aviso mensal no WhatsApp do escritório |
| 12/12/2026 | Claude | **Auditoria do financeiro:** regra única do caixa (`regrasCaixa.ts`) em todas as telas (reserva RDB, crédito de cliente, fatura de cartão e repasse ao cliente do extrato não contam); Fluxo de caixa com escolha escritório/pessoal/tudo, sem acordo em dobro e sem cancelados; rentabilidade sem acordo em dobro; inadimplência só da empresa; contrato não duplica proposta aceita |
| 17/11/2026 | Claude | Encargos de atraso pela cláusula do contrato de cada cliente (multa, juros e IPCA pro rata die), no aviso, na cobrança e no portal; campos de multa/juros saem de Configurações |
| 17/11/2026 | Claude | Vencimentos diários no WhatsApp do escritório (vencidas com multa 2% + juros 1% a.m. do dia); cobrança ao cliente só como rascunho para aprovar, recalculado todo dia; régua automática de e-mail e WhatsApp ao cliente desligada |
| 16/11/2026 | Claude | Dativo só entra no A Receber quando sai na lista de pagamento da Sefaz: "disponível para recebimento", sem data, acumulado em qualquer mês até a baixa; card "Disponível para recebimento (dativo)"; valor arbitrado, senão o estimado. Antes entrava toda nomeação não paga, com o estimado |
| 14/10/2026 | Claude | Prestação de contas padrão do acordo: "Recebi e repassei" abre o texto para copiar e o botão de envio pelo WhatsApp |
| 09/10/2026 | Claude | Aviso diário (8h) de parcelas de acordo que vencem hoje, amanhã e em 2 dias, e das vencidas sem baixa |
| 08/10/2026 | Claude | A Receber e "Recebi um pagamento" viraram serviços compartilhados (tela + assistente) |
| 08/10/2026 | Claude | Baixa unificada em `baixaAReceber.ts` (telas + assistente do WhatsApp); baixa repetida não altera a data de pagamento |
| 07/10/2026 | Claude | A Receber: em caso de parceria, a coluna Valor mostra só a sua parte (total e parte da parceira em letra menor) |
| 07/10/2026 | Claude | A Receber mostra o processo de cada linha e separa o que é seu do que é da parceira (cards e Resultados) |
| 07/10/2026 | Claude | A Receber: filtro de mês/período, cards seguindo o período; corrigido card Vencido que mostrava R$ 0,00 |
| 02/10/2026 | Claude | "Recebi um pagamento" pelo botão + e pelo comprovante no WhatsApp |
| 02/10/2026 | Claude | Acordos detectados nas movimentações + cadastro rápido de acordo |
| 30/09/2026 | Claude | Previsão realista do mês (taxa histórica de recebimento) e pipeline de propostas ponderado |
| 03/09/2026 | Claude | Criação do documento |
| 04/09/2026 | Claude | Adicionado painel de destaque no topo da Visão Geral — resultado do mês, previsão, a receber 30d, projeção 90d |
| 22/09/2026 | Claude | Unificadas as 3 contas de "Inadimplência" que podiam divergir (Cockpit, topo do Financeiro, aging) — todas usam `getFinanceSummary()`; a 4ª (fila de cobrança) mantém escopo próprio (só parcelas de cliente) de propósito, e recalcula sozinha todo dia às 6h50 |
| 23/09/2026 | Claude | "Meta do mês" da Visão Geral unificada com o motor real (`getGoalProgress()`) — antes calculava do zero a partir de `office_settings` + projeção de caixa, podendo divergir do que o briefing matinal mostrava para o mesmo dia |

---
◀ [Agenda](07-agenda.md) · [Visão geral](00-visao-geral.md) · Próximo: [Repasses e parcerias](09-repasses.md) ▶
