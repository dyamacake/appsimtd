-- Banco de dados do Simulador Tesouro Direto
CREATE DATABASE IF NOT EXISTS simulador_tesouro
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE simulador_tesouro;

-- Titulos disponiveis para compra no Tesouro Direto
CREATE TABLE IF NOT EXISTS titulos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  vencimento DATE NULL,
  taxa_rendimento DECIMAL(9,6) NULL COMMENT 'Taxa anual em % (ex: 6.250000 = 6,25% a.a.)',
  preco_unitario DECIMAL(14,8) NULL COMMENT 'Preco unitario com 8 casas decimais',
  taxa_tipo ENUM('PRE','IPCA','SELIC') NOT NULL DEFAULT 'PRE',
  atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_nome_vencimento (nome, vencimento)
);

-- Historico de taxas (Selic, Meta Selic, IPCA, IGP-M) importadas do Banco Central
CREATE TABLE IF NOT EXISTS taxas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  indicador VARCHAR(30) NOT NULL COMMENT 'SELIC, SELIC_DIARIA, SELIC_ANUAL_CONV, META_SELIC, IPCA_12M, IPCA_MENSAL, SELIC_PROJ, IPCA_PROJ, IGPM_PROJ',
  valor DECIMAL(12,6) NOT NULL COMMENT 'Percentual (ex: 10.500000 = 10,5%)',
  data_referencia DATE NULL,
  atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_ind_data (indicador, data_referencia)
);

-- Simulacoes gravadas pelo usuario
CREATE TABLE IF NOT EXISTS simulacoes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  titulo_nome VARCHAR(120) NULL,
  taxa_anual DECIMAL(9,6) NOT NULL,
  aporte_inicial DECIMAL(14,2) NOT NULL,
  aporte_mensal DECIMAL(14,2) NOT NULL,
  anos INT NOT NULL,
  meses INT NOT NULL,
  montante DECIMAL(16,2) NOT NULL,
  total_investido DECIMAL(16,2) NOT NULL,
  ganho_nominal DECIMAL(16,2) NOT NULL,
  montante_real DECIMAL(16,2) NOT NULL,
  ganho_real DECIMAL(16,2) NOT NULL,
  ipca_proj DECIMAL(9,6) NULL,
  selic_proj DECIMAL(9,6) NULL,
  igpm_proj DECIMAL(9,6) NULL,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Logs de importacao de titulos (botao direto e upload de arquivo JSON)
CREATE TABLE IF NOT EXISTS logs_importacao_titulos (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  origem ENUM('TESOURO_DIRETO_BOTAO', 'ARQUIVO_JSON') NOT NULL,
  acao VARCHAR(80) NOT NULL COMMENT 'Ex: CLICK_BTN_ATUALIZAR, SELECIONAR_ARQUIVO_JSON',
  status ENUM('SUCESSO', 'ERRO', 'PARCIAL') NOT NULL,
  http_status INT NULL COMMENT 'Status HTTP retornado pelo Tesouro Direto ou validacao',
  nome_arquivo VARCHAR(255) NULL COMMENT 'Nome do arquivo na importacao manual JSON',
  tamanho_bytes INT NULL COMMENT 'Tamanho em bytes do arquivo ou resposta recebida',
  layout_esperado JSON NOT NULL COMMENT 'Contrato esperado pelo parser (entrada e destino)',
  layout_recebido JSON NULL COMMENT 'Chaves, tipos e diferencas detectadas no payload recebido',
  layout_compativel TINYINT(1) NULL COMMENT '1 = atende ao layout esperado, 0 = divergente',
  conteudo_bruto LONGTEXT NULL COMMENT 'JSON/HTML/texto exato recebido antes do parse',
  dados_importados JSON NULL COMMENT 'Array de titulos normalizados apos o parse',
  qtd_recebidos INT NOT NULL DEFAULT 0,
  qtd_importados INT NOT NULL DEFAULT 0,
  qtd_ignorados INT NOT NULL DEFAULT 0,
  mensagem_erro TEXT NULL,
  duracao_ms INT NULL,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_logs_imp_origem_data (origem, criado_em),
  INDEX idx_logs_imp_status (status, criado_em)
);

-- ============================================================
-- MIGRACAO (se voce ja criou o banco com a versao anterior):
-- ALTER TABLE titulos MODIFY preco_unitario DECIMAL(14,8) NULL;
-- ALTER TABLE titulos MODIFY taxa_rendimento DECIMAL(9,6) NULL;
-- ALTER TABLE simulacoes ADD COLUMN igpm_proj DECIMAL(9,6) NULL AFTER selic_proj;
-- Execute o CREATE TABLE IF NOT EXISTS logs_importacao_titulos acima.
-- ============================================================
