-- ============================================================
-- Migration 196 - Conector do Claude por login (30/11/2026)
-- A pessoa cola no Claude o endereco do CRM e entra com o login do CRM
-- (OAuth 2.1 com PKCE). Tres tabelas novas, nada existente muda:
-- clientes registrados pelo Claude, codigos de autorizacao (10 minutos,
-- uso unico) e conexoes (tokens de acesso e de renovacao, so o hash).
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS claude_oauth_clientes (
  client_id      VARCHAR(64) NOT NULL PRIMARY KEY,
  nome           VARCHAR(120) NOT NULL,
  redirect_uris  TEXT NOT NULL,
  criado_em      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS claude_oauth_codigos (
  codigo_hash     CHAR(64) NOT NULL PRIMARY KEY,
  client_id       VARCHAR(64) NOT NULL,
  user_id         INT NOT NULL,
  redirect_uri    TEXT NOT NULL,
  code_challenge  VARCHAR(128) NOT NULL,
  expira_em       DATETIME NOT NULL,
  usado_em        DATETIME NULL,
  KEY idx_claude_oauth_codigos_expira (expira_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS claude_oauth_conexoes (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  user_id           INT NOT NULL,
  client_id         VARCHAR(64) NOT NULL,
  nome_cliente      VARCHAR(120) NOT NULL,
  acesso_hash       CHAR(64) NOT NULL,
  acesso_expira     DATETIME NOT NULL,
  renovacao_hash    CHAR(64) NOT NULL,
  renovacao_expira  DATETIME NOT NULL,
  versao_sessao     INT NOT NULL DEFAULT 0,
  criada_em         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultimo_uso        DATETIME NULL,
  usos              INT UNSIGNED NOT NULL DEFAULT 0,
  revogada_em       DATETIME NULL,
  UNIQUE KEY uq_claude_oauth_acesso (acesso_hash),
  UNIQUE KEY uq_claude_oauth_renovacao (renovacao_hash),
  KEY idx_claude_oauth_conexoes_user (user_id, revogada_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
