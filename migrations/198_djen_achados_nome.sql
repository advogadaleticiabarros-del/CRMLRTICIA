-- ============================================================
-- Migration 198 - Publicacoes achadas pelo nome da advogada (10/12/2026)
-- A busca no DJEN pelo nome (com variacoes de grafia) acha publicacao com a
-- OAB errada ou sem OAB. Processo que ja esta no CRM recebe a publicacao
-- normalmente; processo fora do CRM NAO e cadastrado sozinho (pode ser
-- homonima): fica aqui para a equipe conferir e sai no relatorio diario.
-- Tabela nova: nada existente muda.
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS djen_achados_nome (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  djen_id          BIGINT UNSIGNED NOT NULL,
  lawyer_id        INT UNSIGNED  NULL,
  process_number   VARCHAR(40)   NOT NULL,
  tribunal         VARCHAR(40)   NULL,
  orgao            VARCHAR(255)  NULL,
  tipo             VARCHAR(255)  NULL,
  disponibilizacao DATE          NULL,
  advogado         VARCHAR(255)  NOT NULL,
  motivo           VARCHAR(255)  NOT NULL,
  link             VARCHAR(1000) NULL,
  texto            MEDIUMTEXT    NULL,
  relatado_em      DATETIME      NULL,
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_djen_achados_nome_djen (djen_id),
  KEY idx_djen_achados_nome_relatado (relatado_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
