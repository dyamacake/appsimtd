ALTER TABLE `cupons` ADD `operacao_id` varchar(36) NOT NULL;--> statement-breakpoint
ALTER TABLE `cupons` ADD `quantidade` decimal(18,8) NOT NULL;--> statement-breakpoint
ALTER TABLE `cupons` ADD `iof` decimal(18,2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE `cupons` ADD `status` enum('ATIVA','CANCELADA') DEFAULT 'ATIVA' NOT NULL;--> statement-breakpoint
ALTER TABLE `cupons` ADD `motivo_cancelamento` varchar(255);--> statement-breakpoint
CREATE INDEX `ix_cupons_operacao` ON `cupons` (`operacao_id`);