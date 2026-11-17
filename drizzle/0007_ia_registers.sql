CREATE TABLE `evidence_controls` (
	`evidence_id` integer NOT NULL,
	`control_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`evidence_id`, `control_id`),
	FOREIGN KEY (`evidence_id`) REFERENCES `evidence_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`control_id`) REFERENCES `controls`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_controls_control_idx` ON `evidence_controls` (`control_id`);--> statement-breakpoint
CREATE TABLE `evidence_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`kind` text DEFAULT 'document' NOT NULL,
	`title` text NOT NULL,
	`location_type` text NOT NULL,
	`location` text NOT NULL,
	`evidence_date` text,
	`provider` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `evidence_items_system_idx` ON `evidence_items` (`system_id`);--> statement-breakpoint
CREATE TABLE `ia_risk_controls` (
	`risk_id` integer NOT NULL,
	`control_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`risk_id`, `control_id`),
	FOREIGN KEY (`risk_id`) REFERENCES `ia_risks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`control_id`) REFERENCES `controls`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ia_risk_controls_control_idx` ON `ia_risk_controls` (`control_id`);--> statement-breakpoint
CREATE TABLE `ia_risks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`impact_assessment_id` integer NOT NULL,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`affected_persons` text DEFAULT '' NOT NULL,
	`likelihood` integer,
	`severity` integer,
	`residual_likelihood` integer,
	`residual_severity` integer,
	`owner` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`origin` text DEFAULT 'user' NOT NULL,
	`template_key` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`impact_assessment_id`) REFERENCES `impact_assessments`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ia_risks_ia_idx` ON `ia_risks` (`impact_assessment_id`);--> statement-breakpoint
CREATE TABLE `remediation_actions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`obligation_id` integer,
	`control_id` integer,
	`risk_id` integer,
	`gap_kind` text,
	`gap_obligation_id` integer,
	`gap_control_id` integer,
	`gap_message` text DEFAULT '' NOT NULL,
	`owner` text DEFAULT '' NOT NULL,
	`due_date` text,
	`due_date_basis` text DEFAULT '' NOT NULL,
	`priority` text DEFAULT 'medium' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`origin` text DEFAULT 'user' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligations`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`control_id`) REFERENCES `controls`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`risk_id`) REFERENCES `ia_risks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `remediation_actions_system_idx` ON `remediation_actions` (`system_id`);