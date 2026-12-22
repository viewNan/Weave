CREATE TABLE alert_deliveries (
  job TEXT NOT NULL,
  alert_day TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending','sent','failed')),
  created_at TEXT NOT NULL,
  error_name TEXT NOT NULL,
  PRIMARY KEY (job, alert_day)
);
