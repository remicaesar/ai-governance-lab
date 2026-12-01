ALTER TABLE `repo_connections` ADD `source_url` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `repo_connections` ADD `fetched_at` text;--> statement-breakpoint
ALTER TABLE `repo_connections` ADD `fetched_commit_sha` text;