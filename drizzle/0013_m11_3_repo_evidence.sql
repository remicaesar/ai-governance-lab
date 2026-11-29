ALTER TABLE `evidence_items` ADD `origin` text DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE `evidence_items` ADD `repo_scan_id` integer;--> statement-breakpoint
ALTER TABLE `evidence_items` ADD `repo_finding_id` integer;