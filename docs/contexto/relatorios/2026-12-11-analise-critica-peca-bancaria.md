# Análise crítica dos contratos na peça bancária — 11/12/2026

## Pedido
A Jessica pediu quatro coisas:
- melhorar a leitura dos documentos, com uma análise crítica;
- entender o que a peça precisa pedir;
- calcular só os últimos 5 anos;
- olhar sempre os empréstimos e os refinanciamentos que não acabam.

Durante a tarefa, ela acrescentou: "todos os processos desse âmbito são consumidor e juizado, não é civil, a responsabilidade é sempre do banco".

## Feito
- **`src/services/analiseContratos.ts`** (novo, em código, sem IA). Para cada contrato, diz se está ativo ou encerrado e qual a prescrição: nenhuma, parcial ou total. Também monta as cadeias de refinanciamento: o contrato que termina e o do mesmo banco que começa até 2 meses depois, quando há sinal de refinanciamento ou o nº de origem está escrito. Gera os pedidos que os dados exigem e os alertas para a equipe. Calcula ainda o teto do Juizado, de 40 salários mínimos.
- **`pecaCalculos.calcularPeca`:**
  - corta os descontos anteriores aos últimos 60 meses e os guarda em `prescricao`;
  - conta o "pago a mais" dos juros só nesse período (`parcelasNaJanela`);
  - anexa a `analise` e junta os alertas aos avisos.
- **Bloco de cálculos e prompt do redator (`pecaDossie.ts`):**
  - o período dos 5 anos;
  - a linha "PRESCRITOS (não pedir)";
  - a "ANÁLISE DOS CONTRATOS";
  - os "PEDIDOS QUE OS DADOS EXIGEM";
  - o aviso do teto;
  - a regra fixa de consumo e Juizado (art. 14 do CDC; Súmulas 297 e 479 do STJ).
- **Regras acrescentadas durante a tarefa (Jessica):**
  - **Meu INSS:** contrato anterior a 17/04/2023 fica marcado como indisponível, na análise e no plano do cliente. Não é pedido à advogada, e a exibição pelo banco cita cada um.
  - **Conta do crédito:** a conta que recebeu o valor (`conta_credito`) é comparada com o banco pagador do benefício na época (`pagamento_beneficio`, HISCRE). Na mesma conta, sai um alerta e o pedido do extrato do período. Em outra conta, sai o sinal de fraude. Sem a conta, o alerta diz onde achá-la.
  - **Margem:** a "Declaração de retenção de portabilidade" é procurada no texto dos documentos, por código, e na leitura. Contratos de bancos diferentes que começam juntos, na mesma margem, são relatados.
- **Leitura do HISCON:** pede também os contratos excluídos, a `origem`, o `motivo_exclusao` e o `contrato_origem`.
- **Endereçamento de consumidor:** "AO DOUTO JUÍZO DO ___º JUIZADO ESPECIAL CÍVEL DA COMARCA DE (CIDADE)/(UF)". A "VARA CÍVEL" escrita pela IA é trocada.
- **Saídas:**
  - o dossiê do Claude traz `resumo.analise` e `resumo.prescritos`;
  - o demonstrativo avisa o que ficou fora por prescrição;
  - o critério da planilha foi reescrito.
- **Instruções do conector e da extensão (`instrucoes.js`):** mostrar a análise antes de redigir, nunca pedir os prescritos e usar o Juizado de consumo.
- **Skill `peca-bancaria-pelo-claude`:** ganhou a seção "Análise crítica, 5 anos e Juizado".

## Verificado
- `tests/analiseContratos.test.mjs`: 15 testes (4 deles das regras do Meu INSS, da conta do crédito, da margem e da leitura), com prescrição parcial e total, cadeia A1 → A2 → A3 ainda ativa, conferências, juros na janela, teto e endereçamento.
- Testes antigos com descontos de 2021 passaram a fixar a data do cálculo em 2025, quando esses descontos ainda estavam nos 5 anos. Os valores esperados não mudaram.
- `npm test`: 1941 passaram, nenhum falhou (36 pulados, que precisam do banco). `npm run lint`: 0 erros. `tsc`: sem erros.

- **Conferido em produção, só leitura:** a análise rodou sobre os contratos já lidos de 4 clientes, com 24 a 44 contratos cada. Saíram:
  - prescrição total, parcial e nenhuma, coerentes com as datas;
  - cadeias de refinanciamento de 2 elos;
  - contratos anteriores a 17/04/2023 marcados como indisponíveis no Meu INSS.

  A conferência mostrou dois casos do HISCON, corrigidos com teste na mesma tarefa:
  - **Excluído antes do 1º desconto** (fim um mês antes do início): agora gera só um alerta, sem pedido e sem entrar em cadeia.
  - **Excluído com fim previsto no futuro e sem desconto lido:** o fim fica sem data, em vez de usar o previsto.
  - `npm test`: 1942 passaram, nenhum falhou.

## Decisões
- **Prescrição:** a regra antiga dizia que, com o desconto ativo, tudo entrava. A nova é a conservadora, por ordem da Jessica: 60 meses, contando o mês do cálculo. Registrada no decision log.
- **Cadeia de refinanciamento:** só é ligada com sinal de refinanciamento, para não juntar dois empréstimos independentes do mesmo banco.
- **Salário mínimo:** fica numa tabela no código, e não na tabela de índices.

## Pendente
- **Leituras já feitas:** não trazem a conta do crédito nem o pagador do benefício. Para essas regras valerem num cliente já lido, é preciso ler os contratos de novo.
- **Instalador da extensão:** não foi gerado. Outra sessão está mexendo na extensão (regras da ação bancária), e o instalador sai quando ela terminar.
- **Todo janeiro:** atualizar `SALARIO_MINIMO` (série 1619 do Bacen).
- **Conferir no primeiro cliente real:** a análise e os pedidos no dossiê.
- **Instalador:** a instrução nova só chega à extensão do Desktop com o .mcpb 0.3.1. No conector por login, chega sozinha.

## Próxima sessão
Se a análise errar num caso real, ponha o caso como teste, com dados fictícios, e ajuste `analiseContratos.ts`.
