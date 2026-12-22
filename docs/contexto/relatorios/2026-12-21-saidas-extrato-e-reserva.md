# Saídas do extrato de 2026 e gráfico da reserva (21/12/2026)

## Pedido
A Jessica pediu para lançar as saídas dos extratos, cadastrar a reserva, criar o gráfico da evolução a partir do fim de 2025 e definir meta e supermeta.

## Feito
- Baixados do e-mail da Dra. os CSV da conta Nubank de 2026, com autorização da Jessica, só leitura. Os temporários foram apagados do servidor.
- Importados os 12 meses no CRM pelo importador do extrato. A classificação conferida da planilha foi aplicada linha a linha, numa transação.
- Gasto do cartão em lançamentos mensais pessoais, com o Jusbrasil como despesa do escritório. O lançamento da fatura de agosto passou de escritório para pessoal.
- Pix entre a Dra. e a cônjuge marcado como transferência dentro da casa.
- Corrigido o importador: o estorno de Pix, que usa o mesmo identificador, era descartado.
- Reserva:
  - tabela `reserva_registros`;
  - serviço `reservaService.ts`, com a curva que passa pelos saldos informados;
  - rotas `GET/POST /api/bank-statement/reserva`;
  - cartão com gráfico, meta e supermeta no Extrato consolidado.
- Skill `separar-extrato-bancario` atualizada.

## Verificado
- 846 linhas classificadas, nenhuma sem par. Todo pagamento de fatura no extrato bate com os lançamentos mensais do cartão somados aos que já existiam.
- A curva da reserva passa pelos dois saldos informados; o rendimento estimado é a diferença entre eles, depois das aplicações e dos resgates.
- Testes novos em `tests/reservaEvolucao.test.mjs` (7) e em `tests/bankStatementImport.test.mjs` (estorno). CI verde nos commits 824e969 e d383152.
- O deploy falhou duas vezes por tempo esgotado na conexão do GitHub com a VPS. A VPS respondia; repetir o job resolveu.
- Cópia antes da gravação na VPS, em `/root/backups/`.

## Decisões
- Ver `docs/manual/17-decision-log.md` (21/12/2026): saldo por pontos informados; cartão e Pix da casa só para conferência.

## Meta e supermeta
- Gravadas em 21/12 com o "sim" da Jessica, para 31/12/2027: meta de 3 meses e supermeta de 4 meses do custo da casa e do escritório. Base: custo médio do 2º semestre de 2026 e Selic esperada de 12,75% para o fim de 2027 (Focus do Banco Central). A meta mantém o ritmo de aplicação de 2026; a supermeta pede o dobro. Os valores ficam só no CRM.
- Conferido pela leitura da evolução no servidor: as duas metas aparecem com quanto falta.

## Pendente
- 19 linhas a revisar no extrato.
- Renda da casa de jan a jun.
- Extrato de 18 a 31/12 e o saldo da reserva no fechamento.
- Claude Code: separar das faturas do Itaú quando a Jessica mandar as que faltam.

## Próxima sessão
No fechamento de dezembro, importar o extrato de 18 a 31/12 e informar o saldo da reserva.
