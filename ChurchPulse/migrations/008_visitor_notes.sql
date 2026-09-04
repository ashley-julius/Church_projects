-- ChurchPulse — 008: Pastoral notes for visitor journeys

CREATE TABLE IF NOT EXISTS visitor_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id UUID NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  note TEXT NOT NULL CHECK (char_length(note) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_visitor_notes_visitor_id
ON visitor_notes(visitor_id);

CREATE INDEX IF NOT EXISTS idx_visitor_notes_created_at
ON visitor_notes(created_at DESC);
