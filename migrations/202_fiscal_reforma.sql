-- ============================================================
-- Migration 202 - Reforma tributaria CBS e IBS (17/12/2026)
-- Pesquisa em docs/pesquisas/2026-12-17-reforma-tributaria-advocacia.md
-- fiscal_emitentes guarda os dois bolsos da Dra. a partir de 2027
--   a pessoa fisica com CNPJ tecnico e a sociedade individual de advocacia
-- fiscal_classificacao guarda so as correcoes manuais de cada recebimento
--   ou despesa (qual CNPJ, natureza, numero da NFS-e, credito)
--   O resto e calculado na hora a partir do A Receber, sem mexer nas
--   tabelas financeiras.
-- Tabelas novas, nada existente muda.
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS fiscal_emitentes (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipo        ENUM('pf','sociedade') NOT NULL,
  nome        VARCHAR(160) NOT NULL,
  documento   VARCHAR(20)  NULL,
  regime      ENUM('pf_regular','simples_das','simples_regular','presumido','nao_contribuinte') NOT NULL,
  reducao30   TINYINT(1)   NOT NULL DEFAULT 1,
  inicio      DATE         NULL,
  ativo       TINYINT(1)   NOT NULL DEFAULT 1,
  observacao  VARCHAR(500) NULL,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fiscal_emitente_tipo (tipo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO fiscal_emitentes (tipo, nome, regime, reducao30, inicio, observacao)
VALUES ('pf', 'Dra. Letícia (pessoa física, CNPJ técnico)', 'pf_regular', 1, '2027-01-01', 'CNPJ técnico obrigatório a partir de 01/01/2027. Informe o número quando sair.');

INSERT IGNORE INTO fiscal_emitentes (tipo, nome, regime, reducao30, inicio, observacao)
VALUES ('sociedade', 'Sociedade individual de advocacia', 'simples_das', 1, NULL, 'Informe CNPJ, data de abertura e o regime escolhido com o contador. Sem data de abertura, nada vai para a sociedade.');

CREATE TABLE IF NOT EXISTS fiscal_classificacao (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fonte        VARCHAR(30)  NOT NULL,
  fonte_id     INT UNSIGNED NOT NULL,
  emitente_id  INT UNSIGNED NULL,
  natureza     VARCHAR(30)  NULL,
  nfse_numero  VARCHAR(60)  NULL,
  com_credito  TINYINT(1)   NOT NULL DEFAULT 0,
  updated_by   INT UNSIGNED NULL,
  updated_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fiscal_fonte (fonte, fonte_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
