-- ============================================================
-- Migration 200 - Contador de atividades e tempo trabalhado (17/12/2026)
-- Pedido da Jessica: contador de atividades e tempo trabalhado para um
-- painel de produtividade. Contagem automatica com ajuste manual.
-- Tres tabelas novas, nada existente muda.
--  atividade_minutos: um registro por pessoa, minuto e origem (tela ou
--    Claude) em que a pessoa agiu. Base do tempo trabalhado.
--  atividade_eventos: cada gravacao na API, com o tipo juridico, a rota
--    sem numeros, o caso e o tempo de resposta (mede o desempenho do MCP).
--  atividade_ajustes: tempo lancado a mao (audiencia, reuniao, diligencia).
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS atividade_minutos (
  user_id  INT UNSIGNED NOT NULL,
  minuto   DATETIME     NOT NULL,
  origem   ENUM('tela','claude') NOT NULL,
  case_id  INT UNSIGNED NULL,
  PRIMARY KEY (user_id, minuto, origem),
  KEY idx_am_minuto (minuto),
  CONSTRAINT fk_am_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS atividade_eventos (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  ocorreu_em  DATETIME     NOT NULL,
  origem      ENUM('tela','claude') NOT NULL,
  tipo        VARCHAR(20)  NOT NULL,
  acao        VARCHAR(120) NOT NULL,
  status      SMALLINT UNSIGNED NOT NULL,
  case_id     INT UNSIGNED NULL,
  client_id   INT UNSIGNED NULL,
  ferramenta  VARCHAR(60)  NULL,
  duracao_ms  INT UNSIGNED NULL,
  KEY idx_ae_user_data (user_id, ocorreu_em),
  KEY idx_ae_data (ocorreu_em),
  KEY idx_ae_ferramenta (ferramenta, ocorreu_em),
  CONSTRAINT fk_ae_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS atividade_ajustes (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  dia         DATE         NOT NULL,
  minutos     SMALLINT UNSIGNED NOT NULL,
  tipo        VARCHAR(20)  NOT NULL,
  case_id     INT UNSIGNED NULL,
  descricao   VARCHAR(255) NULL,
  criado_por  INT UNSIGNED NOT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_aa_user_dia (user_id, dia),
  CONSTRAINT fk_aa_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
