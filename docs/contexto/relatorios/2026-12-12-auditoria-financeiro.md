# Auditoria do financeiro inteiro (12/12/2026)

## Pedido
Dra. Letícia: "Todo o meu financeiro está errado, preciso que analise tudo, o CRM inteiro, e ajuste entradas, saídas, despesas gerais, despesas pessoais, empresa, tudo [...] observe de onde vem todas as entradas e faça da forma correta." Depois, liberou o acesso ao banco e pediu "faça tudo que for necessário".

## Feito
**Mapa das fontes:** o financeiro junta 10 lugares. Antes de corrigir, cada um foi conferido no banco de produção (só leitura):
- lançamentos (`financial_records`);
- receitas e parcelas de contrato;
- parcelas de proposta (vazia);
- êxitos (RPV);
- dativo e correspondente;
- Contas a Pagar e extrato (`cashflow_entries`);
- repasses e acordos.

**Erros de cálculo corrigidos (código):**
1. **Reserva RDB contada como despesa da empresa** na Visão geral, no fechamento do mês, no painel, no Cockpit, no relatório executivo e no briefing (R$ 11.804,66 em ago/2026). Só o Fluxo de caixa a ignorava.
2. **Extrato do Nubank repetindo o CRM:**
   - pagamento da fatura do cartão (R$ 4.503,35 + R$ 550), já lançada à mão como "Nubank Leticia" (R$ 5.483);
   - repasse ao cliente do acordo (R$ 700) como despesa;
   - créditos de clientes (R$ 8.251,34) somados aos recebimentos do CRM no Fluxo de caixa.
3. **Acordo em dobro** no Fluxo de caixa e na rentabilidade por cliente/caso: o honorário do acordo já vira lançamentos e era somado de novo.
4. **Fluxo de caixa** misturava empresa e casa e contava cancelados no previsto. Agora abre em "Só o escritório", com "Só pessoal" e "Tudo junto" à escolha.
5. **Inadimplência e "receita por área"** não separavam a empresa, e o dativo não seguia a regra da lista da Sefaz.
6. **Situação "vencido"** ficava fora do total a receber e a pagar.
7. **Contrato assinado depois de proposta aceita** lançava os honorários de novo. Não aconteceu nos dados atuais, mas o código permitia. E o contrato sem parcelamento criava receita sem parcela, invisível nos totais.

A regra única está em `src/services/regrasCaixa.ts` (`caixaConta()`). Teste: `tests/regrasCaixa.test.mjs` (12 testes, incluindo o que barra consulta nova sem a regra).

**Dados corrigidos (cópia antes em `/root/backups/financeiro-auditoria-antes-20261212.sql`):**
- 7 lançamentos pessoais "Salário/Adiantamento Jessica" foram para a categoria "Salário cônjuge". Estavam como "Honorários iniciais", "Outras entradas" e "Salário próprio".
- 1 lançamento repetido de R$ 0 (nº 100, igual ao nº 99) foi cancelado.

**O que estava certo (conferido):** receitas e parcelas de contrato batem; não há proposta duplicada; parcerias estão coerentes (valor cheio entra, repasse da parceira sai, e o A Receber mostra só a parte do escritório); o repasse pendente do caso 103 é legítimo (caso ativo).

## Verificado
- Banco de produção, antes x depois da regra, em ago/2026: a despesa da empresa caiu de **R$ 23.450,01** para **R$ 5.892,00** (fatura do cartão, seguro, licenciamento, OAB e correspondente contratado). As entradas do Fluxo caíram de R$ 14.931,03 para R$ 6.679,69. Os outros meses ficaram iguais, porque o extrato só tem agosto.
- `npm run lint`: 0 erros. `npm run build`: ok. `npm test`: 1.994 testes, 1.958 passaram, 0 falhas; os outros ficam pulados localmente e rodam no CI, que precisa de banco.
- O script `scripts/auditar-financeiro.sql` rodou em produção, com os blocos de dobro, receita sem parcela e categoria suspeita vazios.

## Decisões
- O extrato do banco só confere: o CRM é a fonte da verdade de cada dinheiro (decision log, 12/12/2026).
- Parceria: o valor cheio continua na Visão geral, com o repasse como saída; o A Receber mostra só a sua parte. O saldo é o mesmo.

## Pendente
Jessica: dizer de qual cliente/caso é cada crédito do extrato de agosto sem lançamento no CRM, para lançar:

| Lançamento do extrato (nº) | Data | Valor | Categoria no extrato |
|---|---|---|---|
| 107 | 04/08 | R$ 260,00 | correspondente |
| 125 | 07/08 | R$ 716,30 | correspondente (parceira) |
| 129 | 11/08 | R$ 175,00 | honorários |
| 136 | 14/08 | R$ 560,00 | correspondente |
| 155 | 19/08 | R$ 350,00 | honorários |
| 160 | 24/08 | R$ 260,00 | correspondente |
| 161 | 24/08 | R$ 1.000,00 | acordo (parte contrária) |

O nome de quem pagou está no próprio lançamento (Financeiro → Extrato Consolidado), ou no bloco 5 de `scripts/auditar-financeiro.sql`.
Total: R$ 3.321,30. Pode ser recebimento agrupado de vários lançamentos. Também: o extrato importado só cobre agosto/2026.

## Próxima sessão
Com a resposta da Jessica, lançar os recebimentos acima pelo módulo de origem ("Recebi um pagamento", correspondente ou acordo), nunca pelo extrato. Seguir a skill `auditar-financeiro`.
