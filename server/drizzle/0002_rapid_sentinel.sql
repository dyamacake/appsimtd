ALTER TABLE `resgates` ADD `operacao_id` varchar(36) NOT NULL;--> statement-breakpoint
ALTER TABLE `resgates` ADD `custo_aplicado` decimal(18,2) NOT NULL;--> statement-breakpoint
CREATE INDEX `ix_resg_operacao` ON `resgates` (`operacao_id`);