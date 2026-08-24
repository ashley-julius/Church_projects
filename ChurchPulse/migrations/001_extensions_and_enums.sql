-- ChurchPulse — 001: Extensions & Enum Types
-- Run first. Requires superuser or a role with CREATE EXTENSION rights.
-- On WSL: sudo -u postgres psql -d churchpulse -f 001_extensions_and_enums.sql

-- UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
-- (pgcrypto gives us gen_random_uuid(); alternative is "uuid-ossp" + uuid_generate_v4())

-- Staff roles — mirrors the RBAC described in the API Engine layer
CREATE TYPE staff_role AS ENUM ('admin', 'shepherd', 'usher');

-- Follow-up task types — the 7-day chain generated on visitor entry
CREATE TYPE task_type AS ENUM (
  'welcome_call',
  'welcome_whatsapp',
  'checkin_message',
  'personal_visit',
  'invite_followup'
);

CREATE TYPE task_status AS ENUM ('pending', 'completed', 'skipped', 'overdue');

-- Messaging Gateway enums
CREATE TYPE message_channel AS ENUM ('whatsapp', 'sms');
CREATE TYPE message_direction AS ENUM ('inbound', 'outbound');
CREATE TYPE message_status AS ENUM ('queued', 'sent', 'delivered', 'failed', 'read');
