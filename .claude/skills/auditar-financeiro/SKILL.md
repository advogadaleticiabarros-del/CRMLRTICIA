---
name: auditar-financeiro
description: Auditar o financeiro do CRM (entradas, saídas, despesas da empresa e pessoais) e achar dinheiro contado duas vezes ou fora do lugar. Use quando pedirem "o financeiro está errado", "os números não batem", "confere o financeiro", ou depois de importar extrato do banco.
---

# Auditar o financeiro

## Quando usar
- "Meu financeiro está errado", "a Visão geral não bate com o Fluxo de caixa", "despesa da empresa alta demais".
- Depois de importar um extrato do Nubank ou de lançar muitas contas de uma vez.

## Onde fica cada dinheiro (fonte da verdade)
Ver `docs/manual/08-cobranca.md`, seção "O que conta no resultado". Resumo:
- **Receitas:** `parcelas`/`receitas` (contrato), `installments` (proposta), `financial_records` (parceria, acordo, avulsos), `case_awards` (RPV/alvará), `dative_payments`, `correspondent_hearings`.
- **Saídas:** `cashflow_entries` (Contas a Pagar, `escopo` empresa/pessoal) e `repasses` (parceira).
- **Extrato do Nubank** (`cashflow_entries.origin='extrato_nubank'`): só confere. A regra está em `src/services/regrasCaixa.ts` (`caixaConta()`), que toda consulta de relatório precisa usar; o teste `tests/regrasCaixa.test.mjs` barra quem esquecer.
- **Números das telas:** `financeSummary.ts` (Visão geral), `monthlyFinance.ts` (fechamento, painel, inadimplência), `cashflowService.ts` (Fluxo de caixa), `controladoriaService.ts` (rentabilidade).

## Passo a passo
1. **Ler os dados (só leitura)** na VPS. O `.env` tem espaço em `EMAIL_FROM`, então não use `source`; monte um `.cnf`:
   ```bash
   E=/home/crmapp/app/.env; g(){ grep -E "^$1=" $E | head -1 | cut -d= -f2- | tr -d "\"'"; }
   printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\n' "$(g DB_HOST)" "$(g DB_PORT)" "$(g DB_USER)" "$(g DB_PASSWORD)" > /root/.q.cnf; chmod 600 /root/.q.cnf
   mysql --defaults-extra-file=/root/.q.cnf "$(g DB_NAME)" --table < /home/crmapp/app/scripts/auditar-financeiro.sql
   ```
2. **Ler cada bloco:** (2) dobro proposta + contrato; (3) receita sem parcela; (4) lançamento repetido; (5) crédito do extrato sem lançamento no CRM; (6) categoria que não combina com empresa/pessoal.
3. **Erro de cálculo** (tela soma errado): corrija no serviço da tela, sempre com `caixaConta()` em `cashflow_entries`, com teste em `tests/regrasCaixa.test.mjs`.
4. **Erro de dado:** faça antes a cópia (`mysqldump ... cashflow_entries financial_records > /root/backups/financeiro-AAAAMMDD.sql`), depois `UPDATE` pelo id. Nunca use `DELETE`: cancele (`status='cancelado'`).

## O que pede o "sim" da Jessica
- Lançar recebimento que só aparece no extrato (bloco 5): é preciso saber o cliente e o caso.
- Mudar empresa ↔ pessoal de uma conta que ela classificou.
- Cancelar lançamento que não seja duplicado evidente (mesmo valor, data e descrição).

## Como conferir
- Compare a despesa da empresa do mês antes e depois, com e sem a regra (consulta no relatório de 12/12/2026: `docs/contexto/relatorios/2026-12-12-auditoria-financeiro.md`).
- Depois do deploy, abra Financeiro → Visão geral e Fluxo de caixa ("Só o escritório") e confira o mês auditado.

## Histórico
- **12/12/2026:** primeira auditoria. A reserva RDB contava como despesa (R$ 11.804,66 em ago); o extrato repetia a fatura do cartão, o repasse ao cliente e os créditos de clientes; o acordo entrava em dobro no Fluxo de caixa; o adiantamento da Jessica estava como honorário. Pendentes: 7 créditos do extrato de ago sem lançamento (R$ 3.321,30).
