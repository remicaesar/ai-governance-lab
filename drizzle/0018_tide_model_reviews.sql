CREATE TABLE `tide_change_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`model_review_id` integer NOT NULL,
	`change_id` integer NOT NULL,
	`explanation` text DEFAULT '' NOT NULL,
	`obligations` text DEFAULT '[]' NOT NULL,
	`controls` text DEFAULT '[]' NOT NULL,
	`remediation` text DEFAULT '' NOT NULL,
	`accept_rationale` text DEFAULT '' NOT NULL,
	`confidence` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`model_review_id`) REFERENCES `tide_model_reviews`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`change_id`) REFERENCES `tide_changes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tide_change_reviews_change_idx` ON `tide_change_reviews` (`change_id`);--> statement-breakpoint
CREATE INDEX `tide_change_reviews_review_idx` ON `tide_change_reviews` (`model_review_id`);--> statement-breakpoint
CREATE TABLE `tide_model_reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`check_run_id` integer NOT NULL,
	`status` text NOT NULL,
	`model` text NOT NULL,
	`requested_model` text NOT NULL,
	`generated_at` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`diff_truncated` integer DEFAULT false NOT NULL,
	`changes_not_reviewed` integer DEFAULT 0 NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`check_run_id`) REFERENCES `tide_check_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tide_model_reviews_run_idx` ON `tide_model_reviews` (`check_run_id`);