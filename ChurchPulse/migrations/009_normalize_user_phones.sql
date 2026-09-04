DO $$
BEGIN
  IF EXISTS (
    SELECT regexp_replace(phone, '[^0-9+]', '', 'g')
    FROM users
    GROUP BY regexp_replace(phone, '[^0-9+]', '', 'g')
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Phone normalization would create duplicate users. Resolve duplicates first.';
  END IF;
END $$;

UPDATE users
SET phone = regexp_replace(phone, '[^0-9+]', '', 'g')
WHERE phone IS DISTINCT FROM regexp_replace(phone, '[^0-9+]', '', 'g');

CREATE UNIQUE INDEX IF NOT EXISTS users_phone_normalized_unique
ON users ((regexp_replace(phone, '[^0-9+]', '', 'g')));
