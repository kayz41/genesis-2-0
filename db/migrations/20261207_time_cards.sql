-- Time Card attendance records; cashier sessions remain a separate workflow.
CREATE TABLE IF NOT EXISTS public.time_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_out_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT time_cards_clock_order_check CHECK (clock_out_at IS NULL OR clock_out_at >= clock_in_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS time_cards_one_open_per_employee_idx
  ON public.time_cards (employee_id) WHERE clock_out_at IS NULL;
CREATE INDEX IF NOT EXISTS time_cards_employee_clock_in_idx
  ON public.time_cards (employee_id, clock_in_at DESC);
