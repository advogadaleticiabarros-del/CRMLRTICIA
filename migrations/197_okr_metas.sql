-- ============================================================
-- Migration 197 - Metas dos OKRs por trimestre (30/11/2026)
-- Dashboards, aba Metas (OKR): cada resultado chave tem uma meta padrao no
-- codigo (services/okrTrimestre.ts). Quando a Dra. muda a meta de um
-- trimestre, ela fica guardada aqui. Tabela nova: nada existente muda.
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS okr_metas (
  trimestre   VARCHAR(7)    NOT NULL,
  chave       VARCHAR(40)   NOT NULL,
  meta        DECIMAL(12,2) NOT NULL,
  updated_by  INT UNSIGNED  NULL,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (trimestre, chave)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
