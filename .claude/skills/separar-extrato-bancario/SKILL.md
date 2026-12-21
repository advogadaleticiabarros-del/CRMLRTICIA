---
name: separar-extrato-bancario
description: Separar o extrato bancário da Dra. (Nubank, PDF ou CSV) em o que é dela (honorários, sucumbência, correspondente, parceria), o que era do cliente (acordo/alvará) e foi repassado, pagamentos de audiência, despesas, cartão, pessoal e reserva, e calcular a entrada real do mês/ano. Use quando pedirem "separe o extrato", "quanto ficou para mim", "o que foi repassado ao cliente", "faltou algum mês".
---

# Separar extrato bancário (entrada real da advogada)

## Quando usar
A Dra. ou a Jessica mandam extratos (pasta `Downloads\PASTA DOCUMENTOS LETICIA\...`) e querem saber o que entrou de verdade para a advogada, o que era de cliente e o que foi repassado.

## Onde fica cada informação
- **Leitor do PDF e do OFX (no git, sem dado pessoal):** `scripts/extrato-pdf/ler_extrato_nubank.py` (`carregar`, `conferir` para PDF; `ler_ofx`, `carregar_ofx` para OFX). O OFX não traz total impresso: confira pela **corrente de saldos**, em que o saldo final de cada mês tem de ser o saldo inicial do seguinte. Novos meses entram com `primeiro_id` alto (ex.: 1001), para não mudar os números das linhas já classificadas.
- **Classificação e planilha (fora do git, têm nomes de clientes):** `C:\Users\prosy\relatorios-claude\extratos-2026\` (`classificar.py` com a lista `PARES` de entrada → repasse, e `planilha.py`). Copie para o scratchpad e rode lá.
- **Dados do CRM para cruzar** (só leitura, exportados para o scratchpad com `mysql -B` na VPS):
  - `clients` (os 6 dígitos do meio do CPF batem com o `•••.XXX.XXX-••` do extrato);
  - `agreements` + `agreement_client_payouts` (bruto, honorários e repasse ao cliente);
  - `correspondent_hearings` (quem paga a audiência);
  - `financial_records`, `parcelas` e `case_awards`;
  - `dative_payments`.

## Passo a passo
1. **Ler:** extraia o texto de cada PDF (pymupdf) e rode `conferir()`. Os totais de cada mês têm de bater ao centavo com os impressos pelo Nubank; se não baterem, o leitor perdeu linha.
2. **Ligar ao CRM** pelo CPF parcial e pelo nome. A cônjuge está cadastrada como cliente, mas é família.
3. **Classificar** em grupos:
   - 1 da advogada;
   - 2 acordo/alvará bruto;
   - 3 repasse ao cliente;
   - 4 correspondente/ajudante pago;
   - 5 despesa do escritório;
   - 6 cartão;
   - 7 pessoal/família;
   - 8 reserva RDB;
   - 9 neutro (estorno, rendimento, conta própria);
   - 0 a conferir.

   O padrão do acordo: a empresa ou o banco deposita o valor cheio e, no mesmo dia ou logo depois, sai o Pix ao cliente. Ligue a entrada ao repasse: **parte da advogada = entrada − repasse**. Sucumbência = 100% da advogada.
4. **Confiança:** "CRM confirma" / "provável" / "a conferir". Nunca chute: na dúvida, "a conferir".
5. **Planilha** em `Downloads\PASTA DOCUMENTOS LETICIA\`. Abas:
   - Resumo (entrada real por mês);
   - Acordos e repasses;
   - Por pagador;
   - Todas as movimentações;
   - A conferir;
   - Conferência com o CRM (por mês e origem, porque um Pix do parceiro ou do escritório paga vários itens do CRM);
   - Extratos que faltam;
   - Como foi feito.
6. **Conferir:** a soma das partes (reserva + família + neutros + dinheiro de cliente + a conferir + entrada real) = total de entradas, em cada mês. Uma linha "a conferir" não pode entrar também em "dinheiro de cliente" (dupla contagem já aconteceu uma vez).

## Fechamento do mês (todo dia 1º)
O CRM cria a tarefa "Fechamento financeiro de <mês>" e avisa o escritório nos dias 1, 5 e 10 (`src/services/fechamentoMensalFinanceiro.ts`). Quando a Jessica mandar o extrato e as faturas:
1. Leia e confira o extrato (passos acima).
2. **Conferência linha a linha com o CRM**, não só por mês. Para cada entrada da advogada, procure no CRM:
   - item **pago** do mesmo cliente ou acordo (`financial_records.agreement_id`, ou o "CRM nº N" da categoria), em até 40 dias; serve uma soma de vários itens, porque um Pix do parceiro ou do escritório paga várias audiências ou entradas;
   - item **em aberto** (parcela ou lançamento pendente), para dar baixa em vez de criar outro;
   - só a **diferença** como complemento quando o CRM tem menos que o banco;
   - sem nada no CRM: receita nova, já paga, na data do Pix.
   O script local `casar.py` faz isso e gera a planilha "Financeiro <ano> - lancamentos propostos para o CRM.xlsx" na pasta da Dra.
3. Mostre os totais por ação e por grupo e peça o "sim" antes de gravar.
4. Feche a tarefa do mês no CRM.

## Regra fiscal
Só o honorário é receita. O dinheiro do cliente que passa pela conta não é, desde que haja **comprovante do repasse** (recibo ou prestação de contas); sem ele, é receita omitida (cartilha de tributação da OAB-GO).

## O que pede o "sim" da Jessica ou da Dra.
- Classificar as linhas "a conferir".
- Lançar no CRM o que entrou no banco e não está lá. Isso é gravar no financeiro: mostre a lista antes.

## Cuidados
- Nada com nome de cliente vai para o git (relatório só com totais). A planilha fica na pasta da Dra.

## Histórico
- **18/12/2026:** abr–out/2026, 509 linhas, totais conferidos. Entrada real de R$ 45.553,27; R$ 25.708,53 repassados a clientes; 59 linhas a conferir. Faltam jan, fev, mar, nov e dez/2026 e as faturas detalhadas do cartão.
- **18/12/2026 (respostas da Dra.):** duas pessoas que recebiam Pix frequentes foram confirmadas como audiência/parceria. Os Pix para elas viram "pago a correspondente/parceria" e os que vêm delas viram receita (parceria ou correspondente). Os nomes estão no `classificar.py` local, no bloco "Respostas da Dra.". Ficaram 49 linhas a conferir. **Regra:** resposta da Dra. vira confiança "Dra. confirmou" e é gravada no bloco de respostas, para valer nos próximos extratos.
- **18/12/2026 (ano completo):** chegaram jan–mar, nov e dez (até 17/12) em OFX. São 846 linhas; a corrente de saldos fecha o ano (só R$ 0,03 de rendimento sem lançamento em out). Entrada real em 2026: R$ 78.490,48; R$ 49.731,28 de clientes, todos repassados; 89 linhas a conferir. Caso novo, o **RPV de parceria**: o banco deposita tudo na conta da Dra., ela envia à parceira os 70% do cliente e os 30% de honorários, e a parceira devolve a metade dos honorários. Só essa devolução é entrada real.
- **18/12/2026 (2ª rodada de respostas):**
  - **Recebimento em dinheiro** (dativo pago em mãos) não aparece no extrato: entra no resumo como linha à parte, "fora do extrato" (`FORA` no `planilha.py`), e soma na entrada real total.
  - **Depósito por engano** (ex.: FGTS que devia ir direto ao fundo): a devolução é repasse, e só a sobra é honorário.
  - Pix frequentes pequenos a pessoas podem ser gastos pessoais (beleza): pergunte antes de chamar de ajudante.
  - Ficaram 64 linhas a conferir. Entrada real de 2026, com o dinheiro em mãos: R$ 81.458,14.
- **21/12/2026 (conferência linha a linha):** das 176 entradas da advogada em 2026, 35 já estavam no CRM (R$ 23.254,92), 4 tinham item em aberto para dar baixa (R$ 2.360,53), 7 precisavam de complemento e 130 não tinham registro nenhum (R$ 49.187,93 entre novos e complementos). Há itens pagos no CRM sem Pix nesta conta (pagos em outra conta ou em dinheiro): não se apagam, ficam anotados. Daqui em diante, o fechamento é mensal, com lembrete do CRM.
- **21/12/2026 (gravação):** com o "sim", foi um SQL gerado (`gerar_sql.py`, local) e aplicado numa transação: baixa de parcela = `recebimentos` + `parcelas` + recálculo de `receitas` + `inadimplencias` + auditoria; receita nova em `financial_records` (pago, data do Pix, banco Nubank, marca "[extrato AAAA nº N]" na descrição, para desfazer). Antes de gravar, faça o mysqldump das tabelas. Não use `pagarInstallment` em lote: ele manda recibo por e-mail ao cliente.
- **21/12/2026 (saídas no CRM):** os CSV da conta vieram do e-mail da Dra., na busca "Extrato da sua conta" (autorizado pela Jessica). Mesmo script de `scripts/fatura-cartao/baixar-do-email.js`, trocando o assunto e a extensão.
  - Importados os 12 meses pelo importador do CRM (`importStatement`), que usa o identificador do Nubank como `bank_ref`. Depois, a classificação da planilha foi aplicada linha a linha, por `bank_ref`, numa transação.
  - Regras de classificação:
    - **Pix entre a Dra. e a cônjuge, nos dois sentidos:** transferência dentro da casa (`is_transferencia_interna=1`). O salário dela entra no lançamento mensal "salário cônjuge", e as faturas do Itaú dela, como gasto pessoal.
    - **Pagamento da fatura do cartão:** `cartao`, só conferência. O gasto entra num lançamento mensal "Fatura cartão Nubank — pagamentos de AAAA-MM" (pessoal), e o Jusbrasil sai dele como despesa do escritório (skill `lancar-fatura-cartao`).
    - **RDB:** transferência interna. O saldo da reserva fica em `reserva_registros`; informe o saldo do app em todo fechamento.
    - **Entradas do escritório:** só conferência; a receita está no CRM. Estornos pessoais entram como entrada pessoal e descontam do gasto.
  - Defeito corrigido: estorno de Pix com o mesmo identificador era descartado (runbook).
  - Marca para desfazer: "[extrato 2026 - saídas]" nos lançamentos de cartão e Jusbrasil. Faça a cópia de `cashflow_entries` antes.

