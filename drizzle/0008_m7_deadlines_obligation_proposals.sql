CREATE TABLE `obligation_proposals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` integer NOT NULL,
	`system_id` integer,
	`entry_id` text NOT NULL,
	`catalogue_version` text NOT NULL,
	`classification_id` integer,
	`ruleset_version` text NOT NULL,
	`decision` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`obligation_id` integer,
	`decided_by` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`classification_id`) REFERENCES `classifications`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `obligation_proposals_scope_idx` ON `obligation_proposals` (`organization_id`,`system_id`,`entry_id`);--> statement-breakpoint
ALTER TABLE `obligations` ADD `deadline_key` text;--> statement-breakpoint
ALTER TABLE `obligations` ADD `provenance` text DEFAULT '' NOT NULL;