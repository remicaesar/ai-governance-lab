CREATE TABLE contacts (
  customer_id UUID REFERENCES customers(id),
  email TEXT NOT NULL,
  opted_in BOOLEAN NOT NULL DEFAULT FALSE
);
