CREATE TABLE `repo_connections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`label` text NOT NULL,
	`kind` text DEFAULT 'local' NOT NULL,
	`local_path` text NOT NULL,
	`default_branch` text DEFAULT '' NOT NULL,
	`organization_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`removed_at` text,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `repo_findings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scan_id` integer NOT NULL,
	`detector_id` text NOT NULL,
	`detector_version` text NOT NULL,
	`category` text NOT NULL,
	`subject` text NOT NULL,
	`file_path` text NOT NULL,
	`line_start` integer NOT NULL,
	`line_end` integer NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`confidence` text NOT NULL,
	`basis` text NOT NULL,
	`status` text NOT NULL,
	`review_note` text DEFAULT '' NOT NULL,
	`reviewed_by` text DEFAULT '' NOT NULL,
	`reviewed_at` text,
	`fingerprint` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`scan_id`) REFERENCES `repo_scans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `repo_findings_scan_idx` ON `repo_findings` (`scan_id`);--> statement-breakpoint
CREATE INDEX `repo_findings_fingerprint_idx` ON `repo_findings` (`fingerprint`);--> statement-breakpoint
CREATE TABLE `repo_scans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`connection_id` integer NOT NULL,
	`mode` text DEFAULT 'fs' NOT NULL,
	`commit_sha` text,
	`branch` text DEFAULT '' NOT NULL,
	`worktree_dirty` text DEFAULT 'unknown' NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`started_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`finished_at` text,
	`files_scanned` integer DEFAULT 0 NOT NULL,
	`files_skipped` integer DEFAULT 0 NOT NULL,
	`skipped` text DEFAULT '[]' NOT NULL,
	`limits_hit` text DEFAULT '[]' NOT NULL,
	`notes` text DEFAULT '[]' NOT NULL,
	`scanner_version` text NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`connection_id`) REFERENCES `repo_connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `repo_scans_connection_idx` ON `repo_scans` (`connection_id`);--> statement-breakpoint
CREATE TABLE `repo_system_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scan_id` integer NOT NULL,
	`system_id` integer NOT NULL,
	`finding_ids` text NOT NULL,
	`field_origins` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`scan_id`) REFERENCES `repo_scans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `repo_system_links_system_idx` ON `repo_system_links` (`system_id`);--> statement-breakpoint
CREATE INDEX `repo_system_links_scan_idx` ON `repo_system_links` (`scan_id`);