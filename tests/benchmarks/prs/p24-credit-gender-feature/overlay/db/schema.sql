CREATE TABLE applicants (
  id UUID PRIMARY KEY,
  full_name TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  postcode TEXT,
  email TEXT,
  gender TEXT,
  annual_income NUMERIC,
  decision TEXT,
  decided_at TIMESTAMP
);
