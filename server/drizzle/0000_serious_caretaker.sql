CREATE TABLE `aplicacoes` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`carteira_id` bigint unsigned NOT NULL,
	`corretora_id` bigint unsigned NOT NULL,
	`titulo_id` bigint unsigned NOT NULL,
	`data_aplicacao` date NOT NULL,
	`quantidade` decimal(18,8) NOT NULL,
	`pu_compra` decimal(18,8) NOT NULL,
	`valor_aplicado` decimal(18,2) NOT NULL,
	`taxa_contratada` decimal(9,4),
	`status` enum('ATIVA','CANCELADA') NOT NULL DEFAULT 'ATIVA',
	`motivo_cancelamento` varchar(255),
	`criado_por` bigint unsigned NOT NULL,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`atualizado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `aplicacoes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `auditoria` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`usuario_id` bigint unsigned,
	`acao` varchar(60) NOT NULL,
	`entidade` varchar(60) NOT NULL,
	`entidade_id` varchar(60),
	`antes` json,
	`depois` json,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `auditoria_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `carteiras` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`nome` varchar(120) NOT NULL,
	`titular` varchar(120),
	`ativa` boolean NOT NULL DEFAULT true,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `carteiras_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_carteiras_nome` UNIQUE(`nome`)
);
--> statement-breakpoint
CREATE TABLE `corretoras` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`nome` varchar(120) NOT NULL,
	`ativa` boolean NOT NULL DEFAULT true,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `corretoras_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_corretoras_nome` UNIQUE(`nome`)
);
--> statement-breakpoint
CREATE TABLE `cupons` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`aplicacao_id` bigint unsigned NOT NULL,
	`data_pagamento` date NOT NULL,
	`valor_bruto` decimal(18,2) NOT NULL,
	`ir` decimal(18,2) NOT NULL DEFAULT '0.00',
	`valor_liquido` decimal(18,2) NOT NULL,
	`criado_por` bigint unsigned NOT NULL,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `cupons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `precos_td` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`titulo_id` bigint unsigned NOT NULL,
	`data_base` date NOT NULL,
	`taxa_compra` decimal(9,4),
	`taxa_venda` decimal(9,4),
	`pu_compra` decimal(18,8),
	`pu_venda` decimal(18,8),
	`pu_base` decimal(18,8),
	CONSTRAINT `precos_td_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_precos_titulo_data` UNIQUE(`titulo_id`,`data_base`)
);
--> statement-breakpoint
CREATE TABLE `resgates` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`aplicacao_id` bigint unsigned NOT NULL,
	`data_resgate` date NOT NULL,
	`quantidade` decimal(18,8) NOT NULL,
	`pu_resgate` decimal(18,8) NOT NULL,
	`valor_bruto` decimal(18,2) NOT NULL,
	`ir` decimal(18,2) NOT NULL DEFAULT '0.00',
	`iof` decimal(18,2) NOT NULL DEFAULT '0.00',
	`taxa_custodia` decimal(18,2) NOT NULL DEFAULT '0.00',
	`valor_liquido` decimal(18,2) NOT NULL,
	`status` enum('ATIVA','CANCELADA') NOT NULL DEFAULT 'ATIVA',
	`motivo_cancelamento` varchar(255),
	`criado_por` bigint unsigned NOT NULL,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `resgates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `selic_diaria` (
	`data` date NOT NULL,
	`taxa_dia` decimal(14,8) NOT NULL,
	`taxa_aa` decimal(9,4),
	CONSTRAINT `selic_diaria_data` PRIMARY KEY(`data`)
);
--> statement-breakpoint
CREATE TABLE `sessoes` (
	`id` varchar(64) NOT NULL,
	`usuario_id` bigint unsigned NOT NULL,
	`expira_em` datetime NOT NULL,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `sessoes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `titulos` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`nome_tesouro` varchar(80) NOT NULL,
	`indexador` enum('SELIC','PRE','IPCA') NOT NULL,
	`paga_juros_semestrais` boolean NOT NULL DEFAULT false,
	`vencimento` date NOT NULL,
	CONSTRAINT `titulos_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_titulos_nome_venc` UNIQUE(`nome_tesouro`,`vencimento`)
);
--> statement-breakpoint
CREATE TABLE `usuarios` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`nome` varchar(120) NOT NULL,
	`email` varchar(190) NOT NULL,
	`senha_hash` varchar(255) NOT NULL,
	`perfil` enum('admin','gestor','operador','consulta') NOT NULL,
	`ativo` boolean NOT NULL DEFAULT true,
	`trocar_senha` boolean NOT NULL DEFAULT true,
	`tentativas_falhas` int NOT NULL DEFAULT 0,
	`bloqueado_ate` datetime,
	`criado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`atualizado_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `usuarios_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_usuarios_email` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `usuarios_carteiras` (
	`usuario_id` bigint unsigned NOT NULL,
	`carteira_id` bigint unsigned NOT NULL,
	CONSTRAINT `usuarios_carteiras_usuario_id_carteira_id_pk` PRIMARY KEY(`usuario_id`,`carteira_id`)
);
--> statement-breakpoint
ALTER TABLE `aplicacoes` ADD CONSTRAINT `aplicacoes_carteira_id_carteiras_id_fk` FOREIGN KEY (`carteira_id`) REFERENCES `carteiras`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `aplicacoes` ADD CONSTRAINT `aplicacoes_corretora_id_corretoras_id_fk` FOREIGN KEY (`corretora_id`) REFERENCES `corretoras`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `aplicacoes` ADD CONSTRAINT `aplicacoes_titulo_id_titulos_id_fk` FOREIGN KEY (`titulo_id`) REFERENCES `titulos`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `aplicacoes` ADD CONSTRAINT `aplicacoes_criado_por_usuarios_id_fk` FOREIGN KEY (`criado_por`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `auditoria` ADD CONSTRAINT `auditoria_usuario_id_usuarios_id_fk` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cupons` ADD CONSTRAINT `cupons_aplicacao_id_aplicacoes_id_fk` FOREIGN KEY (`aplicacao_id`) REFERENCES `aplicacoes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cupons` ADD CONSTRAINT `cupons_criado_por_usuarios_id_fk` FOREIGN KEY (`criado_por`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `precos_td` ADD CONSTRAINT `precos_td_titulo_id_titulos_id_fk` FOREIGN KEY (`titulo_id`) REFERENCES `titulos`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `resgates` ADD CONSTRAINT `resgates_aplicacao_id_aplicacoes_id_fk` FOREIGN KEY (`aplicacao_id`) REFERENCES `aplicacoes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `resgates` ADD CONSTRAINT `resgates_criado_por_usuarios_id_fk` FOREIGN KEY (`criado_por`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessoes` ADD CONSTRAINT `sessoes_usuario_id_usuarios_id_fk` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `usuarios_carteiras` ADD CONSTRAINT `usuarios_carteiras_usuario_id_usuarios_id_fk` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `usuarios_carteiras` ADD CONSTRAINT `usuarios_carteiras_carteira_id_carteiras_id_fk` FOREIGN KEY (`carteira_id`) REFERENCES `carteiras`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ix_aplic_carteira` ON `aplicacoes` (`carteira_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_aplic_titulo` ON `aplicacoes` (`titulo_id`);--> statement-breakpoint
CREATE INDEX `ix_aplic_corretora` ON `aplicacoes` (`corretora_id`);--> statement-breakpoint
CREATE INDEX `ix_audit_entidade` ON `auditoria` (`entidade`,`entidade_id`);--> statement-breakpoint
CREATE INDEX `ix_audit_usuario` ON `auditoria` (`usuario_id`);--> statement-breakpoint
CREATE INDEX `ix_cupons_aplicacao` ON `cupons` (`aplicacao_id`);--> statement-breakpoint
CREATE INDEX `ix_resg_aplicacao` ON `resgates` (`aplicacao_id`,`status`);--> statement-breakpoint
CREATE INDEX `ix_resg_data` ON `resgates` (`data_resgate`);--> statement-breakpoint
CREATE INDEX `ix_sessoes_usuario` ON `sessoes` (`usuario_id`);