CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
CREATE TABLE "backup_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trigger" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"file_name" text,
	"size_bytes" bigint,
	"sha256" text,
	"copies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" text,
	"requested_by" uuid,
	CONSTRAINT "backup_runs_trigger_chk" CHECK ("backup_runs"."trigger" in ('AUTO','MANUAL')),
	CONSTRAINT "backup_runs_status_chk" CHECK ("backup_runs"."status" in ('RUNNING','OK','FAILED'))
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "removed_by" uuid;--> statement-breakpoint
ALTER TABLE "attachments" ADD COLUMN "remove_reason" text;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "backup_runs" ADD CONSTRAINT "backup_runs_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "backup_runs_started" ON "backup_runs" USING btree ("started_at");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachments_entity" ON "attachments" USING btree ("entity_type","entity_id");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_entity_type_chk" CHECK ("attachments"."entity_type" in ('sales_invoice','payment'));--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_mime_chk" CHECK ("attachments"."mime_type" in ('image/jpeg','image/png','image/webp','application/pdf'));--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_removed_chk" CHECK (("attachments"."removed_at" is null and "attachments"."removed_by" is null and "attachments"."remove_reason" is null) or ("attachments"."removed_at" is not null and "attachments"."removed_by" is not null and "attachments"."remove_reason" is not null));
--> statement-breakpoint
-- New permissions (20 Dec 2026): hiding an attached photo, and running / configuring backups.
INSERT INTO permissions (code, description) VALUES
  ('attachments.remove', 'Hide a photo or scan attached to a bill or payment (the file is kept)'),
  ('backups.manage',     'See backup status, run a backup now and choose extra backup folders');
--> statement-breakpoint
-- Owner has every permission; Administrator gets both of these too.
INSERT INTO role_permissions (role_id, permission_code) VALUES
  ('00000000-0000-7000-8000-000000000101', 'attachments.remove'),
  ('00000000-0000-7000-8000-000000000101', 'backups.manage'),
  ('00000000-0000-7000-8000-000000000102', 'attachments.remove'),
  ('00000000-0000-7000-8000-000000000102', 'backups.manage');
--> statement-breakpoint
-- Usernames are matched without case at login, so they must be unique without case.
CREATE UNIQUE INDEX users_username_lower ON users (lower(username));
--> statement-breakpoint
-- An attachment row is never deleted or rewritten. The only change allowed is hiding it once,
-- with who, when and why.
CREATE FUNCTION ibms_freeze_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'attachments can not be deleted' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.removed_at IS NOT NULL THEN
    RAISE EXCEPTION 'attachment % is already removed', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  IF NEW.id <> OLD.id OR NEW.entity_type <> OLD.entity_type OR NEW.entity_id <> OLD.entity_id
     OR NEW.file_name <> OLD.file_name OR NEW.mime_type <> OLD.mime_type OR NEW.size_bytes <> OLD.size_bytes
     OR NEW.sha256 <> OLD.sha256 OR NEW.storage_path <> OLD.storage_path
     OR NEW.caption IS DISTINCT FROM OLD.caption
     OR NEW.uploaded_by <> OLD.uploaded_by OR NEW.uploaded_at <> OLD.uploaded_at THEN
    RAISE EXCEPTION 'attachment % can only be marked removed', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER attachments_frozen BEFORE UPDATE OR DELETE ON attachments FOR EACH ROW EXECUTE FUNCTION ibms_freeze_attachment();
