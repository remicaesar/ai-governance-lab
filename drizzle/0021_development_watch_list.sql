ALTER TABLE `regulatory_developments` ADD `pending` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `regulatory_developments` ADD `affects` text DEFAULT '[]' NOT NULL;