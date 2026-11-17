CREATE TABLE `development_candidates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`adapter` text NOT NULL,
	`candidate_key` text NOT NULL,
	`kind` text DEFAULT 'development' NOT NULL,
	`jurisdiction` text NOT NULL,
	`title` text NOT NULL,
	`event_type` text NOT NULL,
	`event_date` text NOT NULL,
	`url` text NOT NULL,
	`related_source_id` text,
	`run_id` text NOT NULL,
	`retrieved_at` text NOT NULL,
	`content_hash` text NOT NULL,
	`evidence_excerpt` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`resolution` text DEFAULT '' NOT NULL,
	`resolved_by` text,
	`resolved_at` text,
	`development_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`related_source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`development_id`) REFERENCES `regulatory_developments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `development_candidates_key_uq` ON `development_candidates` (`candidate_key`);--> statement-breakpoint
CREATE INDEX `development_candidates_status_idx` ON `development_candidates` (`status`);