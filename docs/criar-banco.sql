-- Execute como root:  mysql -u root -p < docs\criar-banco.sql
-- Troque a senha antes de executar.
CREATE DATABASE IF NOT EXISTS apptd3
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'apptd3'@'localhost' IDENTIFIED BY 'troque-esta-senha';
GRANT ALL PRIVILEGES ON apptd3.* TO 'apptd3'@'localhost';
FLUSH PRIVILEGES;
