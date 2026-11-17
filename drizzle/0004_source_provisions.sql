CREATE TABLE `reference_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity` text NOT NULL,
	`entity_key` text NOT NULL,
	`action` text NOT NULL,
	`changes` text DEFAULT '[]' NOT NULL,
	`actor` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reference_changes_entity_idx` ON `reference_changes` (`entity`,`entity_key`);--> statement-breakpoint
CREATE TABLE `source_provisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`provision` text NOT NULL,
	`status` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`verified_by` text,
	`verified_date` text,
	`excerpt_hash` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `source_provisions_source_provision_uq` ON `source_provisions` (`source_id`,`provision`);--> statement-breakpoint
CREATE TABLE `source_verifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`scope` text DEFAULT 'source' NOT NULL,
	`status` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`verified_by` text,
	`method` text NOT NULL,
	`provisions` text DEFAULT '[]' NOT NULL,
	`verified_date` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `source_verifications_source_idx` ON `source_verifications` (`source_id`);--> statement-breakpoint
ALTER TABLE `comparison_entries` ADD `seed_rev` integer;--> statement-breakpoint
ALTER TABLE `comparison_entries` ADD `seed_hash` text;--> statement-breakpoint
ALTER TABLE `regulatory_developments` ADD `seed_rev` integer;--> statement-breakpoint
ALTER TABLE `regulatory_developments` ADD `seed_hash` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `sub_jurisdiction` text;--> statement-breakpoint
ALTER TABLE `sources` ADD `seed_rev` integer;--> statement-breakpoint
ALTER TABLE `sources` ADD `seed_hash` text;--> statement-breakpoint
CREATE INDEX `sources_subjur_idx` ON `sources` (`sub_jurisdiction`);--> statement-breakpoint
-- Hand-added (not generated): start each existing record's verification history with the decision it already holds.
INSERT INTO `source_verifications` (`source_id`, `scope`, `status`, `note`, `verified_by`, `method`, `provisions`, `verified_date`)
SELECT `id`, 'source', `verification_status`, `verification_notes`, `verified_by`, 'migrated', '[]', `last_verified_date`
FROM `sources` WHERE `verification_status` <> 'UNVERIFIED' OR `verified_by` IS NOT NULL;