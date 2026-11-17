CREATE TABLE `control_obligations` (
	`control_id` integer NOT NULL,
	`obligation_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`control_id`, `obligation_id`),
	FOREIGN KEY (`control_id`) REFERENCES `controls`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `control_obligations_obligation_idx` ON `control_obligations` (`obligation_id`);--> statement-breakpoint
-- The migrator runs inside one transaction, where these PRAGMAs are no-ops: openDatabase (lib/db/open.ts) turns foreign-key
-- enforcement off around migrations and runs foreign_key_check before turning it back on, so the table rebuilds below
-- do not fire ON DELETE actions on control_obligations.
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_controls` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` integer NOT NULL,
	`system_id` integer,
	`description` text NOT NULL,
	`purpose` text DEFAULT '' NOT NULL,
	`owner` text DEFAULT '' NOT NULL,
	`testing_method` text DEFAULT '' NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`review_date` text,
	`status` text DEFAULT 'design' NOT NULL,
	`deleted_at` text,
	`deleted_reason` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Hand-edited (not generated): each control's organisation is its system's; its single obligation link moves to control_obligations.
INSERT INTO `control_obligations`("control_id", "obligation_id", "created_at") SELECT "id", "obligation_id", "created_at" FROM `controls` WHERE "obligation_id" IS NOT NULL AND "obligation_id" IN (SELECT "id" FROM `obligations`);--> statement-breakpoint
INSERT INTO `__new_controls`("id", "organization_id", "system_id", "description", "purpose", "owner", "testing_method", "evidence", "review_date", "status", "deleted_at", "deleted_reason", "created_at") SELECT "id", (SELECT "organization_id" FROM `ai_systems` WHERE `ai_systems`."id" = `controls`."system_id"), "system_id", "description", "purpose", "owner", "testing_method", "evidence", "review_date", "status", "deleted_at", "deleted_reason", "created_at" FROM `controls`;--> statement-breakpoint
DROP TABLE `controls`;--> statement-breakpoint
ALTER TABLE `__new_controls` RENAME TO `controls`;--> statement-breakpoint
CREATE TABLE `__new_obligations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` integer NOT NULL,
	`system_id` integer,
	`source_id` text,
	`provision` text NOT NULL,
	`obligation` text NOT NULL,
	`actor` text NOT NULL,
	`applicability_rationale` text DEFAULT '' NOT NULL,
	`required_controls` text DEFAULT '' NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`control_owner` text DEFAULT '' NOT NULL,
	`implementation_status` text DEFAULT 'not_started' NOT NULL,
	`deadline` text,
	`verification_status` text DEFAULT 'UNVERIFIED' NOT NULL,
	`open_question` text DEFAULT '' NOT NULL,
	`voluntary` integer DEFAULT false NOT NULL,
	`deleted_at` text,
	`deleted_reason` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
-- Hand-edited (not generated): each existing obligation stays its system's, under that system's organisation; none is voluntary until marked.
INSERT INTO `__new_obligations`("id", "organization_id", "system_id", "source_id", "provision", "obligation", "actor", "applicability_rationale", "required_controls", "evidence", "control_owner", "implementation_status", "deadline", "verification_status", "open_question", "voluntary", "deleted_at", "deleted_reason", "created_at") SELECT "id", (SELECT "organization_id" FROM `ai_systems` WHERE `ai_systems`."id" = `obligations`."system_id"), "system_id", "source_id", "provision", "obligation", "actor", "applicability_rationale", "required_controls", "evidence", "control_owner", "implementation_status", "deadline", "verification_status", "open_question", 0, "deleted_at", "deleted_reason", "created_at" FROM `obligations`;--> statement-breakpoint
DROP TABLE `obligations`;--> statement-breakpoint
ALTER TABLE `__new_obligations` RENAME TO `obligations`;--> statement-breakpoint
PRAGMA foreign_keys=ON;