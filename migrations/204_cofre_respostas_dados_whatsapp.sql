-- Migration 204 - Cofre de respostas da assistente e dados do WhatsApp (22/12/2026)
-- Pedido da Jessica: guardar cada resposta juridica num cofre com indice, para
-- reaproveitar quando outra pessoa perguntar o mesmo, e colher dados do WhatsApp.
-- cofre_respostas guarda so a pergunta GERAL, nunca nome, telefone ou caso.
-- Tabelas novas, nada existente muda.
CREATE TABLE IF NOT EXISTS cofre_respostas (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pergunta      VARCHAR(400) NOT NULL,
  area          VARCHAR(40)  NOT NULL DEFAULT 'outro',
  tema          VARCHAR(80)  NOT NULL DEFAULT 'Geral',
  resposta      TEXT         NOT NULL,
  fontes        JSON         NOT NULL,
  embedding     JSON         NULL,
  situacao      ENUM('nova','conferida','bloqueada') NOT NULL DEFAULT 'nova',
  usos          INT UNSIGNED NOT NULL DEFAULT 0,
  usada_em      DATETIME     NULL,
  pesquisada_em DATETIME     NOT NULL,
  conferida_por VARCHAR(120) NULL,
  conferida_em  DATETIME     NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cr_area (area, tema),
  INDEX idx_cr_situacao (situacao, usos),
  INDEX idx_cr_pesquisada (pesquisada_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cofre_usos (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cofre_id     INT UNSIGNED NOT NULL,
  rascunho_id  INT UNSIGNED NOT NULL,
  reaproveitou TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_cu_cofre (cofre_id),
  INDEX idx_cu_rascunho (rascunho_id),
  INDEX idx_cu_created (created_at),
  CONSTRAINT fk_cu_cofre FOREIGN KEY (cofre_id) REFERENCES cofre_respostas(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS whatsapp_conversa_dados (
  phone         VARCHAR(30)  NOT NULL PRIMARY KEY,
  tipo          VARCHAR(20)  NOT NULL DEFAULT 'outro',
  canal         VARCHAR(20)  NOT NULL DEFAULT 'nao_informado',
  anuncio       VARCHAR(200) NULL,
  area          VARCHAR(20)  NULL,
  assunto       VARCHAR(40)  NULL,
  cidade        VARCHAR(80)  NULL,
  lida_ate      DATETIME     NULL,
  atualizado_em DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_wcd_tipo (tipo, canal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
