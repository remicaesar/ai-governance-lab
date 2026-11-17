CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`entity` text NOT NULL,
	`entity_id` integer NOT NULL,
	`action` text NOT NULL,
	`before` text,
	`after` text,
	`actor` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_log_entity_idx` ON `audit_log` (`entity`,`entity_id`);--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `deleted_reason` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `controls` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `controls` ADD `deleted_reason` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `obligations` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `obligations` ADD `deleted_reason` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `deleted_reason` text DEFAULT '' NOT NULL;