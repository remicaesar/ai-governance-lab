CREATE TABLE `tide_decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pull_request_id` integer NOT NULL,
	`check_run_id` integer NOT NULL,
	`change_id` integer NOT NULL,
	`fingerprint` text NOT NULL,
	`decision` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`expires_at` text,
	`link_workspace` text DEFAULT '' NOT NULL,
	`link_kind` text DEFAULT '' NOT NULL,
	`link_id` integer,
	`link_label` text DEFAULT '' NOT NULL,
	`needs_review` integer DEFAULT false NOT NULL,
	`carried_from_id` integer,
	`decided_at` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`pull_request_id`) REFERENCES `tide_pull_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`check_run_id`) REFERENCES `tide_check_runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`change_id`) REFERENCES `tide_changes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tide_decisions_change_idx` ON `tide_decisions` (`change_id`);--> statement-breakpoint
CREATE INDEX `tide_decisions_pr_idx` ON `tide_decisions` (`pull_request_id`);--> statement-breakpoint
CREATE INDEX `tide_decisions_run_idx` ON `tide_decisions` (`check_run_id`);