CREATE TABLE `matter_info` (
	`id` integer PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`client_name` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`confidentiality` text DEFAULT 'standard' NOT NULL,
	`plugin_matter_slug` text DEFAULT '' NOT NULL,
	`prepared_by` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`closed_at` text
);
--> statement-breakpoint
CREATE TABLE `system_components` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'model' NOT NULL,
	`supplier` text DEFAULT '' NOT NULL,
	`model_version` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `system_dependencies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`depends_on_system_id` integer NOT NULL,
	`nature` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`depends_on_system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `eu_nexus` text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `eu_nexus_basis` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `autonomy_level` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `tools_and_actions` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `reversibility` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `approval_gates` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `kill_switch` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `sub_processors` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `data_retention` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `ai_systems` ADD `plugin_data` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `org_type` text DEFAULT 'fictional' NOT NULL;--> statement-breakpoint
UPDATE `organizations` SET `org_type` = 'real_client' WHERE `is_fictional` = 0;