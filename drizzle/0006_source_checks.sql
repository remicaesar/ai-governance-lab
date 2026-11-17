CREATE TABLE `source_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`run_id` text DEFAULT '' NOT NULL,
	`checked_at` text NOT NULL,
	`origin` text NOT NULL,
	`recipe` text NOT NULL,
	`endpoint` text DEFAULT '' NOT NULL,
	`http_status` integer,
	`outcome` text NOT NULL,
	`document_hash` text,
	`provision_hashes` text DEFAULT '{}' NOT NULL,
	`diff_summary` text DEFAULT '' NOT NULL,
	`detail` text DEFAULT '' NOT NULL,
	`bytes` integer,
	`checked_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `source_checks_source_idx` ON `source_checks` (`source_id`,`checked_at`);--> statement-breakpoint
CREATE TABLE `source_review_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`check_id` integer,
	`kind` text NOT NULL,
	`summary` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution` text DEFAULT '' NOT NULL,
	`resolved_by` text,
	`resolved_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`check_id`) REFERENCES `source_checks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `source_review_items_status_idx` ON `source_review_items` (`status`);--> statement-breakpoint
CREATE INDEX `source_review_items_source_idx` ON `source_review_items` (`source_id`);--> statement-breakpoint
ALTER TABLE `sources` ADD `fetch_recipe` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `fetch_target` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `licence_class` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `fetch_recipe_origin` text DEFAULT 'default' NOT NULL;