-- Refund request system. Additive only: no existing table is altered.
-- The app also applies this idempotently at runtime (lib/refunds/db.ts).

CREATE TABLE IF NOT EXISTS refund_verifications (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders(id),
  method text NOT NULL,                 -- 'account' | 'email'
  challenge_hash text UNIQUE,
  code_hash text,
  token_hash text UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refund_files (
  id serial PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  kind text NOT NULL,                   -- 'payment_proof' | 'refund_proof'
  order_id integer NOT NULL REFERENCES orders(id),
  verification_id integer REFERENCES refund_verifications(id),
  uploaded_by text NOT NULL,            -- 'customer' | admin username
  file_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  received_bytes integer NOT NULL DEFAULT 0,
  data bytea NOT NULL DEFAULT ''::bytea,
  complete boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refund_requests (
  id serial PRIMARY KEY,
  reference text NOT NULL UNIQUE,
  order_id integer NOT NULL REFERENCES orders(id),
  customer_id text,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  account_number text NOT NULL,
  account_name text NOT NULL,
  proof_payment_file_id integer NOT NULL REFERENCES refund_files(id),
  proof_refund_file_id integer REFERENCES refund_files(id),
  status text NOT NULL DEFAULT 'refund_requested',
  admin_notes text,
  customer_message text,
  verification_method text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  refunded_at timestamptz
);

-- At most one open (requested/processing) refund per order.
CREATE UNIQUE INDEX IF NOT EXISTS refund_requests_one_active_per_order
  ON refund_requests (order_id)
  WHERE status IN ('refund_requested', 'refund_processing');

CREATE INDEX IF NOT EXISTS refund_requests_order_idx ON refund_requests (order_id);

CREATE TABLE IF NOT EXISTS refund_status_history (
  id serial PRIMARY KEY,
  refund_id integer NOT NULL REFERENCES refund_requests(id),
  from_status text,
  to_status text NOT NULL,
  actor text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS refund_status_history_refund_idx ON refund_status_history (refund_id);

CREATE TABLE IF NOT EXISTS refund_rate_limits (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 0
);

-- Added later: bank or e-wallet name for the refund destination.
ALTER TABLE refund_requests ADD COLUMN IF NOT EXISTS bank_name text;
