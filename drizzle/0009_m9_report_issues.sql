CREATE TABLE `report_issues` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product` text NOT NULL,
	`subject_id` integer NOT NULL,
	`version` integer NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`prepared_by` text DEFAULT '' NOT NULL,
	`prepared_on` text NOT NULL,
	`reviewed_by` text DEFAULT '' NOT NULL,
	`reviewed_on` text,
	`issued_on` text,
	`notes` text DEFAULT '' NOT NULL,
	`change_summary` text DEFAULT '' NOT NULL,
	`content_hash` text NOT NULL,
	`markdown` text NOT NULL,
	`doc` text NOT NULL,
	`csv` text,
	`audit_cursor` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `report_issues_version_idx` ON `report_issues` (`product`,`subject_id`,`version`);--> statement-breakpoint
ALTER TABLE `impact_assessments` ADD `usage_period` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `impact_assessments` ADD `governance_and_complaints` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `impact_assessments` ADD `dpia_reference` text DEFAULT '' NOT NULL;