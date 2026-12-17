-- ==========================================================================
-- Guia — schema do MariaDB
-- --------------------------------------------------------------------------
-- Como usar:
--   1. Crie o banco:   CREATE DATABASE guia CHARACTER SET utf8mb4;
--   2. Importe:        mysql -u root -p guia < server/schema.sql
--      (ou importe pelo phpMyAdmin/HeidiSQL/DBeaver)
--   3. Configure o .env na raiz do projeto (veja .env.example).
--
-- Observação: se você só configurar o .env e subir o backend
-- (npm run server), as tabelas abaixo são criadas automaticamente e o
-- usuário padrão admin/admin é semeado (senha hasheada). Este arquivo é
-- para quem prefere criar na mão / revisar a estrutura.
-- ==========================================================================

CREATE TABLE IF NOT EXISTS usuarios (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  login VARCHAR(80) NOT NULL UNIQUE,
  nome VARCHAR(160) NOT NULL DEFAULT '',
  senha_hash VARCHAR(255) NOT NULL,          -- scrypt$sal$hash (nunca texto puro)
  papel ENUM('admin','comum') NOT NULL DEFAULT 'comum',
  ativo TINYINT(1) NOT NULL DEFAULT 1,
  trocar_senha TINYINT(1) NOT NULL DEFAULT 0,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS assistentes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sistema VARCHAR(190) NOT NULL,
  url_origem VARCHAR(500) NOT NULL DEFAULT '',
  nome_assistente VARCHAR(190) NOT NULL DEFAULT '',
  base_json LONGTEXT NOT NULL,               -- assistant_guide.json completo
  criado_por VARCHAR(80) NOT NULL DEFAULT '',
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_assistentes_sistema (sistema)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tutoriais (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  assistente_id INT UNSIGNED NULL,
  titulo VARCHAR(255) NOT NULL,
  modulo VARCHAR(190) NOT NULL DEFAULT '',
  tipo ENUM('automatico','manual') NOT NULL DEFAULT 'automatico',
  duracao_segundos INT UNSIGNED NOT NULL DEFAULT 0,
  arquivo_video VARCHAR(500) NOT NULL DEFAULT '',
  arquivo_srt VARCHAR(500) NOT NULL DEFAULT '',   -- legenda .srt (gerar áudio depois)
  arquivo_vtt VARCHAR(500) NOT NULL DEFAULT '',
  roteiro_json LONGTEXT NULL,                      -- passos/legendas do tutorial
  tempos_json LONGTEXT NULL,                       -- tempos de cada passo
  criado_por VARCHAR(80) NOT NULL DEFAULT '',
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tutoriais_assistente (assistente_id),
  CONSTRAINT fk_tutoriais_assistente FOREIGN KEY (assistente_id)
    REFERENCES assistentes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS perguntas_sem_resposta (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  assistente_id INT UNSIGNED NULL,
  sistema VARCHAR(190) NOT NULL DEFAULT '',
  pergunta TEXT NOT NULL,
  respondida TINYINT(1) NOT NULL DEFAULT 0,
  resposta TEXT NULL,
  criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_perguntas_sistema (sistema),
  CONSTRAINT fk_perguntas_assistente FOREIGN KEY (assistente_id)
    REFERENCES assistentes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- O usuário padrão (admin / admin, senha hasheada) é criado pelo backend
-- na primeira conexão — não insira senha em texto puro aqui.
