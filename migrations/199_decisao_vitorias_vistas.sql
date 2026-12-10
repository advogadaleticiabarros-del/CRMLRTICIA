-- ============================================================
-- Migration 199 - Vitorias ja vistas no Resumo do dia (10/12/2026)
-- A janela do Resumo do dia mostra os parabens por decisao favoravel
-- (lida pelo Leitor de decisoes em decisao_leituras) uma vez por pessoa.
-- Esta tabela guarda quem ja viu qual decisao, para nao repetir.
-- Tabela nova: nada existente muda.
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS decisao_vitorias_vistas (
  user_id     INT UNSIGNED NOT NULL,
  leitura_id  INT UNSIGNED NOT NULL,
  visto_em    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, leitura_id),
  KEY idx_dvv_leitura (leitura_id),
  CONSTRAINT fk_dvv_user    FOREIGN KEY (user_id)    REFERENCES users(id)            ON DELETE CASCADE,
  CONSTRAINT fk_dvv_leitura FOREIGN KEY (leitura_id) REFERENCES decisao_leituras(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
