-- ChurchPulse — 007: Task completion timestamp
ALTER TABLE tasks
ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

-- Backfill historic completed tasks using due_date as the best available proxy.
UPDATE tasks
SET completed_at = due_date
WHERE status = 'completed'
  AND completed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_completed_at
ON tasks (completed_at)
WHERE completed_at IS NOT NULL;
