---
name: impostos-reforma
description: Cuidar dos impostos da reforma tributária (CBS/IBS) no CRM — fechar o mês para o contador, corrigir qual CNPJ (pessoa física ou sociedade) recebeu, informar NFS-e, atualizar o perfil fiscal e as alíquotas. Use quando pedirem "quanto guardar de imposto", "fecha os impostos do mês", "manda para o contador", "abriu o CNPJ da sociedade", "saiu a alíquota de 2029".
---

# Impostos da reforma (CBS/IBS)

## Quando usar
- Fechar o mês (dia 1º chega no WhatsApp do escritório o resumo de **Impostos da reforma**).
- A sociedade individual abriu o CNPJ, o CNPJ técnico saiu, ou mudou o regime (Simples DAS ou por fora).
- Saiu norma nova com alíquota (2029 em diante).
- Recebimento caiu no CNPJ errado, ou falta a NFS-e.

## Onde fica cada coisa
- **Regras (puras, testadas):** `src/services/fiscal/regrasFiscais.ts`: alíquotas por ano, 30% da advocacia, natureza, data do fato gerador (dativo no pagamento), qual CNPJ recebe, resumo, calendário. Testes em `tests/regrasFiscais.test.mjs`.
- **Banco:** `src/services/fiscal/fiscalMysql.ts`. Os recebimentos vêm da lista do A Receber (`montarAReceber`, todas as áreas). Tabelas:
  - `fiscal_emitentes`: os 2 CNPJs;
  - `fiscal_classificacao`: só correções manuais, por `fonte`+`fonte_id`; `fonte='despesa'` marca crédito de conta paga;
  - `office_settings.fiscal_aliquotas`: troca de alíquota.
- **Rotas:** `/api/fiscal/*` (`src/routes/fiscal.ts`). Gravar pelo Claude pede o "sim" (trava `acessoClaude`).
- **Telas:** Financeiro → **Impostos (reforma)** (`public/impostos.js`). Também aparece no A Receber (CNPJ e imposto em cada linha), no painel da Visão geral e no Relatório do contador (DRE).
- **Pesquisa e fontes:** `docs/pesquisas/2026-12-17-reforma-tributaria-advocacia.md`.

## Passo a passo
1. **Abriu a sociedade:** Financeiro → Impostos → cartão "Sociedade individual". Informe CNPJ, data de abertura e regime (decisão do contador) e salve. Só o administrador pode. A partir da data, os contratados vão para a sociedade; dativo, sucumbência e RPV/alvará ficam na pessoa física.
2. **Fechar o mês:** escolha o mês e confira a coluna "CNPJ que recebe" e as linhas "sem NFS-e". Depois, "Baixar planilha do contador" e envie ao contador.
3. **Corrigir um recebimento:** troque o CNPJ, a natureza ou digite a NFS-e na própria linha (salva sozinho).
4. **Créditos:** em "Despesas da empresa", marque as contas cuja nota veio com CBS/IBS.
5. **Alíquota nova:** na tabela "Alíquotas por ano", troque CBS/IBS de 2029+ e salve. Se mudar 2027/2028, edite `TABELA` em `regrasFiscais.ts`, ajuste o teste e publique.

## O que pede o "sim" da Jessica ou da Dra.
- Mudar o regime ou a data de abertura da sociedade.
- Decidir se a sucumbência entra na base (hoje fica "à parte").
- Usar a cláusula de tributos no modelo de contrato.

## Como conferir
- `node --test tests/regrasFiscais.test.mjs` (regras e ligações).
- Em produção, a mesma conta da tela:
  `sudo -u crmapp node -e "require('dotenv').config(); require('./dist/services/fiscal/fiscalMysql').resumoFiscal('AAAA-MM').then(r=>{console.log(r.total_reservar, r.emitentes.map(e=>[e.emitente.tipo,e.recebido,e.reservar]));process.exit(0)})"`

## Histórico
- **17/12/2026:** criado. Decisão da Dra.: CNPJ técnico (PF) e sociedade individual. A sociedade começa sem data (tudo na PF) e com regime "Simples DAS", até o contador definir.
