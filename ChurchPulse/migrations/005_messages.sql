-- ChurchPulse — 005: Messages
-- Full WhatsApp/SMS log, both directions. The Messaging Gateway worker
-- writes outbound rows on send and updates `status` from delivery-receipt
-- webhooks; inbound rows come from webhook-received replies.

CREATE TABLE messages (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id   UUID NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
  channel      message_channel NOT NULL,
  direction    message_direction NOT NULL,
  body         TEXT NOT NULL,
  status       message_status NOT NULL DEFAULT 'queued',
  sent_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Visitor's full message thread, chronological
CREATE INDEX idx_messages_visitor_sent ON messages (visitor_id, sent_at);

-- Worker's delivery-receipt webhook needs to find the outbound message fast
CREATE INDEX idx_messages_status ON messages (status);
