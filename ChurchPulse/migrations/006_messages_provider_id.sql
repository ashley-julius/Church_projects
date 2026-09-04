-- ChurchPulse — 006: Messages — provider message ID
-- The Messaging Gateway needs to correlate an inbound delivery-receipt
-- webhook (e.g. "message abc123 was delivered") back to the row we
-- created when we sent it. WhatsApp/SMS providers return their own
-- message ID at send time — we store it here to match on later.

ALTER TABLE messages ADD COLUMN provider_message_id VARCHAR(100);

CREATE INDEX idx_messages_provider_id ON messages (provider_message_id);
