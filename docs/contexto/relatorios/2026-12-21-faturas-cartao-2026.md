# Faturas do cartão de 2026 no CRM (21/12/2026)

## Pedido
A Jessica pediu para lançar as faturas dos cartões, ver com o que vão os gastos e onde economizar em 2027. Perguntou se dava para pegar as faturas no e-mail e autorizou.

## Feito
- Baixados do e-mail da Dra. os CSV e PDF das faturas Nubank (fev/2026 a jan/2027). Usei a ligação `email_integration`, só leitura, buscando só os e-mails de fatura. Os arquivos temporários foram apagados do servidor.
- Os pagamentos das faturas foram conferidos com os do extrato bancário.
- Classificação por categoria, com planilha de análise na pasta da Dra. (fora do git).
- Código:
  - categorias novas no cartão: saúde, casa, lazer e "IA para trabalho (escritório)";
  - correção da importação, que travava com compras idênticas no mesmo dia.
- Importadas 11 faturas no CRM, com categorias e regras por loja.
- Skill nova `lancar-fatura-cartao`, com os programas em `scripts/fatura-cartao/`.

## Verificado
- Todos os pagamentos do cartão saídos da conta em 2026 aparecem nas faturas, mesmo valor e data.
- Total de compras por mês no CRM igual à soma de cada CSV. Nenhuma compra ficou a revisar.
- Testes:
  - `tests/cardCategorias.test.mjs`: 3 testes passando;
  - teste novo de compras idênticas em `tests/cardStatementImport.test.mjs`, que roda no CI com banco;
  - CI e deploy verdes nos commits 51e13e6 e 711adc8.
- Cópia das tabelas antes da carga feita na VPS, em `/root/backups/`.

## Decisões
- "IA para trabalho (escritório)" é a única categoria de escritório no cartão (Jusbrasil, Claude Code). O resto é pessoal até a Dra. dizer o contrário.
- Valores de gastos pessoais ficam só na planilha local, nunca no git.
- O detalhe da fatura continua fora do saldo; o pagamento da fatura já é saída do extrato.

## Pendente
- A Dra. responde a aba "A confirmar" (viagens, móveis, celular).
- Fatura de jan/2026, que não estava no e-mail.
- Valor mensal do Claude Code e desde quando.
- Pagamentos do cartão dos outros meses no caixa, junto com as saídas do extrato.
- Reconectar o e-mail dos tribunais, sem autorização desde 06/11.

## Próxima sessão
Lançar as saídas do extrato bancário de 2026 (inclui os pagamentos do cartão que faltam no caixa) e o Claude Code como IA para trabalho.
