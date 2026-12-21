-- ============================================================
-- Migration 203 - Reserva da Dra. (21/12/2026)
-- Pedido da Jessica: grafico de evolucao da reserva (RDB) a partir dos
-- R$ 15.000 do fim de 2025, com meta e supermeta.
-- O extrato so traz aplicacoes e resgates. Os saldos vem daqui (tipo saldo),
-- informados a mao, e a meta e a supermeta tambem.
-- Tabela nova, nada existente muda.
-- IMPORTANTE: o runner divide por ponto e virgula e remove linhas iniciadas
-- por dois tracos, entao nenhum conteudo abaixo contem esses caracteres.
-- ============================================================

CREATE TABLE IF NOT EXISTS reserva_registros (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipo ENUM('saldo','meta','supermeta') NOT NULL,
  data DATE NOT NULL,
  valor DECIMAL(12,2) NOT NULL,
  nota VARCHAR(255) NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reserva_tipo_data (tipo, data)
)
