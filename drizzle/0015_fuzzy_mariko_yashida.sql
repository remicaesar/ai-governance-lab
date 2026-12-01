CREATE TABLE `model_assist_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`scan_id` integer NOT NULL,
	`task` text NOT NULL,
	`requested_model` text NOT NULL,
	`response_model` text NOT NULL,
	`request` text NOT NULL,
	`request_sha256` text NOT NULL,
	`finding_ids` text NOT NULL,
	`omitted` integer DEFAULT 0 NOT NULL,
	`actor` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`scan_id`) REFERENCES `repo_scans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `model_assist_runs_scan_idx` ON `model_assist_runs` (`scan_id`);--> statement-breakpoint
CREATE TABLE `model_suggestions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`scan_id` integer NOT NULL,
	`origin` text DEFAULT 'model' NOT NULL,
	`kind` text NOT NULL,
	`field` text,
	`title` text DEFAULT '' NOT NULL,
	`text` text NOT NULL,
	`finding_ids` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`decided_by` text DEFAULT '' NOT NULL,
	`decided_at` text,
	`applied_to` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `model_assist_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `model_suggestions_scan_idx` ON `model_suggestions` (`scan_id`);--> statement-breakpoint
CREATE INDEX `model_suggestions_run_idx` ON `model_suggestions` (`run_id`);