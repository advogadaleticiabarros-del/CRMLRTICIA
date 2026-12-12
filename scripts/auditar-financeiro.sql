-- Auditoria do financeiro (só leitura). Rodar na VPS:
--   mysql --defaults-extra-file=<cnf com DB_* do .env> crmjuridico --table < auditar-financeiro.sql
-- Ver .claude/skills/auditar-financeiro/SKILL.md

-- 1) Foto de todas as fontes
SELECT 'financial_records' t, tipo k, escopo e, status s, COUNT(*) n, SUM(valor) v FROM financial_records GROUP BY tipo, escopo, status
UNION ALL SELECT 'installments', '', '', status, COUNT(*), SUM(valor) FROM installments GROUP BY status
UNION ALL SELECT 'parcelas', '', '', status, COUNT(*), SUM(valor_final) FROM parcelas GROUP BY status
UNION ALL SELECT 'case_awards', kind, '', status, COUNT(*), SUM(valor_escritorio) FROM case_awards GROUP BY kind, status
UNION ALL SELECT 'cashflow', type, escopo, CONCAT(status,'/',COALESCE(origin,'-'),'/transf',is_transferencia_interna), COUNT(*), SUM(amount) FROM cashflow_entries GROUP BY type, escopo, status, origin, is_transferencia_interna
UNION ALL SELECT 'repasses', tipo, '', status, COUNT(*), SUM(valor) FROM repasses GROUP BY tipo, status
UNION ALL SELECT 'dative_payments', '', '', status, COUNT(*), SUM(value) FROM dative_payments GROUP BY status
UNION ALL SELECT 'correspondent', '', '', status, COUNT(*), SUM(value) FROM correspondent_hearings GROUP BY status;

-- 2) Proposta aceita E contrato assinado lançando os mesmos honorários
SELECT 'proposta+contrato' chk, p.id proposta, r.id receita, r.valor FROM propostas p
  JOIN installments i ON i.proposta_id = p.id
  JOIN receitas r ON r.client_id = p.client_id AND r.descricao LIKE 'Honorários contratuais%'
 GROUP BY p.id, r.id, r.valor;

-- 3) Receita sem parcela (some de todos os totais)
SELECT 'receita sem parcela' chk, r.id, r.valor FROM receitas r WHERE NOT EXISTS (SELECT 1 FROM parcelas p WHERE p.receita_id = r.id);

-- 4) Lançamento repetido (mesmo cliente, valor e vencimento)
SELECT 'lancamento repetido' chk, f1.id, f2.id, f1.valor, f1.due_date FROM financial_records f1
  JOIN financial_records f2 ON f2.id > f1.id AND f2.tipo = f1.tipo AND f2.client_id <=> f1.client_id
   AND ABS(f2.valor - f1.valor) < 0.01 AND f2.due_date <=> f1.due_date
 WHERE f1.status <> 'cancelado' AND f2.status <> 'cancelado';

-- 5) Crédito do extrato na empresa sem lançamento no CRM (conferir com a Jessica)
SELECT 'extrato sem CRM' chk, ce.id, DATE(ce.paid_at) dt, ce.amount, ce.category, LEFT(ce.counterparty,25) quem FROM cashflow_entries ce
 WHERE ce.origin='extrato_nubank' AND ce.type='entrada' AND ce.escopo='empresa' AND ce.is_transferencia_interna=0 AND ce.amount>1
   AND NOT EXISTS (SELECT 1 FROM financial_records f WHERE f.tipo='receita' AND f.status='pago' AND ABS(f.valor-ce.amount)<0.01 AND ABS(DATEDIFF(COALESCE(f.paid_at,f.due_date),ce.paid_at))<=45)
   AND NOT EXISTS (SELECT 1 FROM parcelas p WHERE p.status='pago' AND ABS(p.valor_final-ce.amount)<0.01 AND ABS(DATEDIFF(p.data_pagamento,ce.paid_at))<=45)
   AND NOT EXISTS (SELECT 1 FROM correspondent_hearings c WHERE c.status='paga' AND ABS(c.value-ce.amount)<0.01 AND ABS(DATEDIFF(c.paid_at,ce.paid_at))<=45)
   AND NOT EXISTS (SELECT 1 FROM dative_payments d WHERE d.status='recebido' AND ABS(d.value-ce.amount)<0.01 AND ABS(DATEDIFF(d.received_date,ce.paid_at))<=45);

-- 6) Categoria que não combina com o escopo (salário como honorário etc.)
SELECT 'categoria suspeita' chk, id, escopo, type, category, LEFT(description,35) d FROM cashflow_entries
 WHERE (escopo='pessoal' AND category IN ('honorario_inicial','honorario_total','honorario_parcela','exito','acordo','dativo','correspondente'))
    OR (escopo='empresa' AND category IN ('salario_conjuge','contribuicao_familiar','moradia','pessoal'));
