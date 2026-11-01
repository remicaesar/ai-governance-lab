CREATE TABLE `act_article_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_ref` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_systems` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`organization_id` integer NOT NULL,
	`name` text NOT NULL,
	`business_purpose` text NOT NULL,
	`jurisdiction` text NOT NULL,
	`model_type` text DEFAULT '' NOT NULL,
	`provider` text DEFAULT '' NOT NULL,
	`intended_users` text DEFAULT '' NOT NULL,
	`data_categories` text DEFAULT '' NOT NULL,
	`deployment_context` text DEFAULT '' NOT NULL,
	`decision_role` text DEFAULT '' NOT NULL,
	`human_oversight` text DEFAULT '' NOT NULL,
	`lifecycle_stage` text DEFAULT 'planned' NOT NULL,
	`responsible_owner` text DEFAULT '' NOT NULL,
	`documentation` text DEFAULT '' NOT NULL,
	`origin` text DEFAULT 'user' NOT NULL,
	`provenance` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `artifact_specs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`tool_key` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`data_export_key` text,
	`contains_personal_data` integer DEFAULT false NOT NULL,
	`publication_url` text,
	`status` text DEFAULT 'spec' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `citation_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`pinpoint` text DEFAULT '' NOT NULL,
	`context_type` text NOT NULL,
	`context_id` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `classifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`answers` text NOT NULL,
	`result` text NOT NULL,
	`analyst_notes` text DEFAULT '' NOT NULL,
	`ruleset_version` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `comparison_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`jurisdiction` text NOT NULL,
	`dimension` text NOT NULL,
	`summary` text NOT NULL,
	`nature` text NOT NULL,
	`source_ids` text DEFAULT '[]' NOT NULL,
	`as_of` text NOT NULL,
	`verification_status` text DEFAULT 'UNVERIFIED' NOT NULL,
	`origin` text DEFAULT 'seed' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `competency_self_ratings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`competency` text NOT NULL,
	`rating` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `controls` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`obligation_id` integer,
	`description` text NOT NULL,
	`purpose` text DEFAULT '' NOT NULL,
	`owner` text DEFAULT '' NOT NULL,
	`testing_method` text DEFAULT '' NOT NULL,
	`evidence` text DEFAULT '' NOT NULL,
	`review_date` text,
	`status` text DEFAULT 'design' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`obligation_id`) REFERENCES `obligations`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `impact_assessments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
	`intended_purpose` text DEFAULT '' NOT NULL,
	`affected_persons` text DEFAULT '' NOT NULL,
	`fundamental_rights_risks` text DEFAULT '' NOT NULL,
	`privacy_risks` text DEFAULT '' NOT NULL,
	`discrimination_risks` text DEFAULT '' NOT NULL,
	`safety_risks` text DEFAULT '' NOT NULL,
	`security_risks` text DEFAULT '' NOT NULL,
	`reliability_risks` text DEFAULT '' NOT NULL,
	`human_oversight` text DEFAULT '' NOT NULL,
	`mitigations` text DEFAULT '' NOT NULL,
	`residual_risks` text DEFAULT '' NOT NULL,
	`risk_owners` text DEFAULT '' NOT NULL,
	`evidence_requirements` text DEFAULT '' NOT NULL,
	`review_status` text DEFAULT 'draft' NOT NULL,
	`reviewer` text DEFAULT '' NOT NULL,
	`origin` text DEFAULT 'user' NOT NULL,
	`provenance` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `journal_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer,
	`studied` text NOT NULL,
	`struggles` text DEFAULT '' NOT NULL,
	`next_steps` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `study_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `lesson_progress` (
	`lesson_slug` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`readings_completed` text DEFAULT '[]' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`completed_at` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `obligations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`system_id` integer NOT NULL,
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
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`system_id`) REFERENCES `ai_systems`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`jurisdiction` text NOT NULL,
	`sector` text DEFAULT '' NOT NULL,
	`is_fictional` integer DEFAULT true NOT NULL,
	`example_key` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `quiz_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`quiz_id` text NOT NULL,
	`lesson_slug` text NOT NULL,
	`answers` text NOT NULL,
	`per_question` text NOT NULL,
	`score` integer NOT NULL,
	`max_score` integer NOT NULL,
	`percent` real NOT NULL,
	`grading_method` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `quiz_attempts_lesson_idx` ON `quiz_attempts` (`lesson_slug`);--> statement-breakpoint
CREATE TABLE `regulatory_developments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`jurisdiction` text NOT NULL,
	`title` text NOT NULL,
	`event_type` text NOT NULL,
	`event_date` text NOT NULL,
	`instrument_status` text DEFAULT '' NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`source_id` text,
	`url` text,
	`verification_status` text DEFAULT 'UNVERIFIED' NOT NULL,
	`stakeholders` text DEFAULT '' NOT NULL,
	`impact_notes` text DEFAULT '' NOT NULL,
	`origin` text DEFAULT 'user' NOT NULL,
	`seed_key` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `research_drafts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`version` integer NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `research_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `research_feedback` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`draft_version` integer,
	`reviewer` text NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `research_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `research_milestones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`title` text NOT NULL,
	`due_date` text,
	`completed_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `research_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `research_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `research_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `research_project_sources` (
	`project_id` integer NOT NULL,
	`source_id` text NOT NULL,
	`role` text DEFAULT 'primary' NOT NULL,
	`review_status` text DEFAULT 'to_read' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`project_id`, `source_id`),
	FOREIGN KEY (`project_id`) REFERENCES `research_projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `research_projects` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`theme` text DEFAULT '' NOT NULL,
	`stage` text DEFAULT 'question' NOT NULL,
	`question` text DEFAULT '' NOT NULL,
	`scope` text DEFAULT '' NOT NULL,
	`hypotheses` text DEFAULT '' NOT NULL,
	`literature_review` text DEFAULT '' NOT NULL,
	`argument` text DEFAULT '' NOT NULL,
	`methodology` text DEFAULT '' NOT NULL,
	`outline` text DEFAULT '' NOT NULL,
	`final_output` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `source_annotations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source_id` text NOT NULL,
	`locator` text DEFAULT '' NOT NULL,
	`body` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`authority` text NOT NULL,
	`jurisdiction` text NOT NULL,
	`source_type` text NOT NULL,
	`legal_status` text DEFAULT 'unknown' NOT NULL,
	`publication_date` text,
	`effective_date` text,
	`last_verified_date` text,
	`url` text,
	`local_file` text,
	`subjects` text DEFAULT '[]' NOT NULL,
	`provisions` text DEFAULT '[]' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`verification_status` text DEFAULT 'UNVERIFIED' NOT NULL,
	`verification_notes` text DEFAULT '' NOT NULL,
	`verified_by` text,
	`review_interval_months` integer DEFAULT 6 NOT NULL,
	`origin` text DEFAULT 'user' NOT NULL,
	`provenance` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sources_type_idx` ON `sources` (`source_type`);--> statement-breakpoint
CREATE INDEX `sources_jur_idx` ON `sources` (`jurisdiction`);--> statement-breakpoint
CREATE TABLE `study_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`focus` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`ended_at` text
);
--> statement-breakpoint
CREATE TABLE `written_work` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`context_type` text NOT NULL,
	`context_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`word_count` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`rubric_self_scores` text DEFAULT '{}' NOT NULL,
	`feedback` text DEFAULT '' NOT NULL,
	`feedback_source` text DEFAULT 'none' NOT NULL,
	`in_portfolio` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `written_work_revisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`work_id` integer NOT NULL,
	`body` text NOT NULL,
	`word_count` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `written_work`(`id`) ON UPDATE no action ON DELETE cascade
);
