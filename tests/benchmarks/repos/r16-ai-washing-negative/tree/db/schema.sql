CREATE TABLE customers (
  id UUID PRIMARY KEY,
  full_name TEXT,
  email TEXT NOT NULL,
  loyalty_points INTEGER
);
