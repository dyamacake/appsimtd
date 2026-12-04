CREATE TABLE `importacoes` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`fonte` enum('tesouro','selic') NOT NULL,
	`status` enum('EXECUTANDO','OK','ERRO') NOT NULL DEFAULT 'EXECUTANDO',
	`completa` boolean NOT NULL DEFAULT false,
	`origem` varchar(20) NOT NULL,
	`registros` int NOT NULL DEFAULT 0,
	`mensagem` varchar(500),
	`iniciada_por` bigint unsigned,
	`iniciada_em` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`concluida_em` datetime,
	CONSTRAINT `importacoes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `importacoes` ADD CONSTRAINT `importacoes_iniciada_por_usuarios_id_fk` FOREIGN KEY (`iniciada_por`) REFERENCES `usuarios`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ix_import_fonte` ON `importacoes` (`fonte`,`iniciada_em`);