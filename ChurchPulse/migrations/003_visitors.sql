-- ChurchPulse — 003: Visitors
-- One row per visit, captured via Usher Mode (name + phone, big tap targets).
--
-- NOTE on repeat visitors: this design records a new row per visit_date,
-- matching a returning guest who shows up again. If you later want a single
-- "person" record with a visit history, split this into `people` +
-- `visits` tables. Keeping it flat for now — matches the original
-- architecture and keeps Usher Mode's insert dead simple.

CREATE TABLE visitors (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name    VARCHAR(100) NOT NULL,
  phone        VARCHAR(20) NOT NULL,
  visit_date   TIMESTAMPTZ NOT NULL DEFAULT now(),
  source       VARCHAR(50),                 -- e.g. 'walk-in', 'invited', 'social_media'
  shepherd_id  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Usher Mode needs to look up "have we seen this phone before?" fast
CREATE INDEX idx_visitors_phone ON visitors (phone);

-- Shepherd Dashboard sorts by visit recency
CREATE INDEX idx_visitors_shepherd_visit_date ON visitors (shepherd_id, visit_date DESC);
