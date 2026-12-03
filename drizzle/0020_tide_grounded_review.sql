ALTER TABLE `tide_change_reviews` ADD `evidence` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_change_reviews` ADD `abstain_code` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_change_reviews` ADD `abstain_note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_model_reviews` ADD `format` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_model_reviews` ADD `system_facts` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_model_reviews` ADD `system_facts_note` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_model_reviews` ADD `chunks_sent` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_model_reviews` ADD `chunks_not_sent` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `tide_model_reviews` ADD `dropped` text DEFAULT '[]' NOT NULL;