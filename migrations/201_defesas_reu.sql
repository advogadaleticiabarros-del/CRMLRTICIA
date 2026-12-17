-- ============================================================
-- Migration 201 - Defesas do reu e a resposta do escritorio (17/12/2026)
-- Fase 2 do MCP juridico (replica e contrarrazoes pelo Claude).
-- A base de defesas fica no codigo (src/services/pecasIntermediarias.ts).
-- Esta tabela guarda:
--  a decisao da Dra. sobre cada defesa da base (aprovada ou descartada),
--    podendo trocar a resposta pelo texto dela
--  as defesas novas que o Claude registra quando a Dra. escreve uma resposta
--    que ainda nao existe (comecam como sugerida)
-- Tabela nova, nada existente muda.
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS defesas_reu (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  chave         VARCHAR(60)  NOT NULL,
  area          VARCHAR(40)  NOT NULL DEFAULT 'consumidor',
  titulo        VARCHAR(200) NOT NULL,
  sinais        JSON         NULL,
  resposta      TEXT         NOT NULL,
  fundamentos   JSON         NULL,
  status        ENUM('sugerida','aprovada','descartada') NOT NULL DEFAULT 'sugerida',
  origem        ENUM('base','claude','tela') NOT NULL DEFAULT 'claude',
  case_id       INT UNSIGNED NULL,
  criada_por    INT UNSIGNED NULL,
  decidida_por  INT UNSIGNED NULL,
  decidida_em   DATETIME     NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_defesas_chave (chave),
  KEY idx_defesas_area_status (area, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
