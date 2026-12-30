CREATE TABLE IF NOT EXISTS members(id serial PRIMARY KEY, name text UNIQUE NOT NULL, rank text NOT NULL);
CREATE TABLE IF NOT EXISTS dues(month text PRIMARY KEY, amount bigint NOT NULL CHECK(amount>=0));
CREATE TABLE IF NOT EXISTS payments(member_id integer REFERENCES members(id), month text REFERENCES dues(month), amount bigint NOT NULL CHECK(amount>=0), PRIMARY KEY(member_id,month));
CREATE TABLE IF NOT EXISTS expenses(id serial PRIMARY KEY, month text NOT NULL, label text NOT NULL, amount bigint NOT NULL CHECK(amount>0));
ALTER TABLE members ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

