-- Genesis Back Office configuration storage.
-- Apply to the isolated Preview database first; do not apply to Production in this phase.
BEGIN;

CREATE TABLE IF NOT EXISTS backoffice_settings (
  module_key text PRIMARY KEY,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES employees(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT backoffice_settings_module_key_check CHECK (
    module_key IN (
      'store','station','printing','customer-display','payments','service-queue',
      'addons','chairs','discounts','taxes','currency','surcharges','stock',
      'labels','notes'
    )
  ),
  CONSTRAINT backoffice_settings_payload_object CHECK (jsonb_typeof(payload) = 'object')
);

CREATE INDEX IF NOT EXISTS backoffice_settings_updated_at_idx
  ON backoffice_settings (updated_at DESC);

COMMIT;
