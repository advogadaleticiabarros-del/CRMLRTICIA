# Fechamento financeiro do mês e conferência banco × CRM (21/12/2026)

## Pedido
Jessica perguntou se já estava tudo no CRM ("preciso do financeiro redondo"). Depois pediu: "o financeiro sempre precisa estar 100% correto e consolidado, preciso de lembretes para lançar as faturas do cartão, e preciso lançar o extrato bancário, todo dia 01 de cada mês".

## Feito
- **Lembrete mensal:** a rotina `financeiro:fechamento-mensal` roda às 8h20 nos dias 1, 5 e 10.
  - No dia 1º, cria a tarefa "Fechamento financeiro de <mês>: extrato bancário e faturas do cartão" e avisa no WhatsApp do escritório.
  - Nos dias 5 e 10, só avisa se a tarefa continuar aberta.
  - Código: `src/services/fechamentoMensalFinanceiro.ts`, mais o cron.
- **Conferência linha a linha** das entradas de 2026 no banco com o CRM (antes era só por mês). Cada entrada foi ligada a um item pago, a um item em aberto (baixa) ou a nada (lançamento novo).
- Skill `separar-extrato-bancario` atualizada com o fechamento mensal e a conferência linha a linha.
- Manual 08 atualizado, com o espelho do Obsidian.

## Verificado
- `npm run build` sem erro; `npm run lint` sem erro (só avisos antigos).
- Testes novos: 7 de 7 passaram.
- `npm test`: 2.028 passaram e 1 falhou (`extensaoClaude`). A falha vem de trabalho de outra sessão ainda sem commit e não entra neste commit.
- A soma bate: R$ 23.254,92 (já no CRM) + R$ 2.360,53 (baixa) + R$ 49.187,93 (novos e complementos) + R$ 3.779,53 (parte já registrada nas linhas com complemento) = R$ 78.582,91, a entrada da advogada no banco.

## Resultado (só totais)
- No banco, a parte da advogada é de R$ 78.582,91; o CRM registrava R$ 30.658,76 recebidos.
- Propostos:
  - 4 baixas;
  - 7 complementos (R$ 1.564,85);
  - 130 receitas novas (R$ 47.623,08): audiências de correspondente R$ 13.480,00, honorários de clientes R$ 21.795,32, parcerias R$ 10.482,82 e acordos/alvarás R$ 1.864,94.
- Dessas receitas novas, 34 são de pagadores sem cadastro no CRM.

## Decisões
- O dia 1º é para o mês anterior. Os lembretes param quando a tarefa é concluída.
- Nos lançamentos, dar baixa no que está em aberto vem antes de criar lançamento novo, para não duplicar.

## Gravação no CRM (com o "sim" da Jessica)
- 137 receitas recebidas (R$ 49.187,93), cada uma com "[extrato 2026 nº N]" na descrição, o que permite desfazer.
- 5 baixas: 2 parcelas de contrato, com o recebimento e o recálculo do contrato, e 3 lançamentos.
- Tudo numa transação, com a auditoria registrada. Cópia de antes: `/root/backups/financeiro-extrato-antes-20261221.sql`.
- Conferência:
  - jan a mai batem ao centavo;
  - no ano, o CRM soma R$ 81.869,76 e o banco R$ 78.582,91;
  - a diferença de R$ 3.286,85 é de itens que o CRM dá como recebidos fora do Nubank, e entre jun e dez há só datas deslocadas.

## Pendente
- Confirmação da Jessica dos itens recebidos fora do Nubank.
- As faturas dos cartões e o extrato de 18 a 31/12.
- As linhas "a conferir".

## Próxima sessão
- Com o "sim", gravar em uma transação (cópia antes, auditoria) e conferir de novo: a diferença banco − CRM tem de dar zero em cada mês.
