CREATE TABLE `tide_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`check_run_id` integer NOT NULL,
	`kind` text NOT NULL,
	`significance` text NOT NULL,
	`rule` text DEFAULT '' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`category` text NOT NULL,
	`subject` text NOT NULL,
	`detector_id` text DEFAULT '' NOT NULL,
	`file_path` text NOT NULL,
	`line_start` integer NOT NULL,
	`line_end` integer NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`changed_fields` text DEFAULT '[]' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`check_run_id`) REFERENCES `tide_check_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tide_changes_run_idx` ON `tide_changes` (`check_run_id`);--> statement-breakpoint
CREATE TABLE `tide_check_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repo_id` integer NOT NULL,
	`pull_request_id` integer,
	`event` text DEFAULT 'pull_request' NOT NULL,
	`head_sha` text NOT NULL,
	`base_sha` text,
	`fail_on` text DEFAULT 'high' NOT NULL,
	`exit_code` integer NOT NULL,
	`outcome` text NOT NULL,
	`added` integer DEFAULT 0 NOT NULL,
	`removed` integer DEFAULT 0 NOT NULL,
	`changed` integer DEFAULT 0 NOT NULL,
	`unchanged` integer DEFAULT 0 NOT NULL,
	`high` integer DEFAULT 0 NOT NULL,
	`medium` integer DEFAULT 0 NOT NULL,
	`low` integer DEFAULT 0 NOT NULL,
	`limits_hit` text DEFAULT '[]' NOT NULL,
	`warnings` text DEFAULT '[]' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`scanner_version` text DEFAULT '' NOT NULL,
	`ran_at` text NOT NULL,
	`run_url` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`repo_id`) REFERENCES `tide_repos`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pull_request_id`) REFERENCES `tide_pull_requests`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `tide_check_runs_repo_idx` ON `tide_check_runs` (`repo_id`);--> statement-breakpoint
CREATE INDEX `tide_check_runs_pr_idx` ON `tide_check_runs` (`pull_request_id`);--> statement-breakpoint
CREATE TABLE `tide_pull_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`repo_id` integer NOT NULL,
	`number` integer NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`author` text DEFAULT '' NOT NULL,
	`url` text DEFAULT '' NOT NULL,
	`base_ref` text DEFAULT '' NOT NULL,
	`head_ref` text DEFAULT '' NOT NULL,
	`state` text DEFAULT 'open' NOT NULL,
	`closed_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`repo_id`) REFERENCES `tide_repos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tide_pull_requests_repo_number_idx` ON `tide_pull_requests` (`repo_id`,`number`);--> statement-breakpoint
CREATE TABLE `tide_repos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`full_name` text NOT NULL,
	`label` text NOT NULL,
	`default_branch` text DEFAULT '' NOT NULL,
	`connection_id` integer,
	`key_hash` text DEFAULT '' NOT NULL,
	`key_issued_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`removed_at` text,
	FOREIGN KEY (`connection_id`) REFERENCES `repo_connections`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `tide_repos_connection_idx` ON `tide_repos` (`connection_id`);