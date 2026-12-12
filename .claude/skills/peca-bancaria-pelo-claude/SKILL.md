---
name: peca-bancaria-pelo-claude
description: Produzir petição inicial de ação bancária (empréstimo consignado, refinanciamento, portabilidade, cartão RMC/RCC) gastando pouco token, com o CRM lendo os documentos uma vez e o Claude só redigindo. Use quando pedirem "faz a inicial do cliente X", "as peças do cliente com vários bancos", ou para mexer no dossiê ou no plano do cliente.
---

# Peça bancária pelo Claude (conector do CRM)

O CRM lê os documentos do cliente **uma vez só** (leitura única, `documento_leituras`). Essa leitura serve para todas as ações dele, de 1 a 5 bancos. Cada ação separa só os contratos do seu banco e da sua tese. O Claude não relê PDF: pede o dossiê e redige.

## Fluxo (qualquer conta do Claude ligada ao CRM)
1. **Achar o caso:** `crm_identificar_caso`, pelo nome do cliente ou pelo número do processo.
2. **Mapa das ações:** `crm_plano_do_cliente(caso_id)`.
   - Mostra quais contratos vão em cada ação (um banco e uma tese por ação), os que ainda estão sem ação e os avisos (ação sem réu, ação sem contrato).
   - Se vier `preparando`, o CRM está lendo os documentos pela primeira vez: chame de novo em cerca de 1 minuto.
3. **Para cada ação:** chame `crm_dossie_da_peca(caso_id)` e redija seguindo o `pedidoDeRedacao`.
   - O dossiê traz a ficha de fatos com a fonte de cada dado, os contratos desta peça, a lista dos que ficam fora, os cálculos, o modelo do cofre, os fundamentos verificados e as regras da Dra.
   - `trechos: true` só se precisar citar um trecho literal de documento.
   - `novo: true` se a Dra. mudou os contratos da ação.
4. **Guardar:** `crm_guardar_documento` na pasta "processos", ligado ao caso.

## Onde fica cada coisa
- **Preparação, a mesma da esteira do CRM:** `prepararPeca` em `src/services/esteiraPeca.ts`. A esteira redige com a IA do servidor (`produzirPeticao`). O Claude recebe a peça preparada por `briefingDaPeca`.
- **Plano, sem IA:** `src/services/planoDoCliente.ts`. A regra de cada contrato é `situacaoNaPeca`, em `contratosDoCaso.ts`.
- **Rotas:** `GET /api/claude/casos/:id/plano` e `GET /api/claude/casos/:id/dossie?trechos=1&novo=1`, em `src/routes/claude.ts`.
- **Espera:** o conector desiste em 60 s. O trabalho roda no servidor e fica guardado por 10 min (`src/services/preparoEmSegundoPlano.ts`). Antes disso, a rota responde "preparando".
- **Ferramentas e instruções do conector:** `extensao-claude/server/ferramentas.js` e `instrucoes.js`. Elas valem para o conector por login e para a extensão.
- **Testes:** `tests/esteiraPeca.test.mjs` (briefing), `tests/planoDoCliente.test.mjs` e `tests/preparoEmSegundoPlano.test.mjs`.

## Planilha e demonstrativo (desde 11/12/2026)
Cada dossiê grava na ação a **planilha de cálculos** e o **demonstrativo de descontos** da própria peça (`src/services/calculosDaPecaClaude.ts`):
- a planilha é um .xlsx, mês a mês, com correção e juros;
- o demonstrativo é um PDF, por contrato;
- os dois levam o nome `(vN · Claude)`, com a versão seguinte da ação.

O kit leva esses dois, porque batem com os números da peça. O dossiê devolve em `anexosGravados` o que foi gravado. Um dossiê novo troca os anteriores do Claude.

## Custo
- **Primeira leitura de um cliente:** usa a IA do servidor uma vez.
- **Cada dossiê:** uma escolha de modelo e os fundamentos (pouco). O texto bruto dos documentos não vai para o Claude.

## Aprimorar
Sempre que uma peça sair errada por falta de dado no dossiê, ponha o dado no `briefingDaPeca`, ou na ficha de fatos, com teste, em vez de mandar o Claude ler o PDF.

## Regras do escritório (desde 11/12/2026)
Antes de analisar contratos, redigir, montar o kit ou protocolar, o Claude chama `crm_regras_acao_bancaria`: 14 seções da Jessica (dados do autor e do réu, Juizado Especial Cível, estrutura da peça, o que não entra, pedidos subsidiários, formatação, citações verificadas, documentos do INSS, análise dos contratos, linguagem, kit, protocolo no PJe e o depois). O texto fica em `extensao-claude/server/regrasAcaoBancaria.js`: mudou uma regra, edite lá (vale para a extensão e o conector; a extensão pede `npm run pack` e versão nova). Na forma, as regras valem acima do modelo; os valores vêm do dossiê.
