BEGIN;
ALTER TABLE dues ADD COLUMN IF NOT EXISTS provisional boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS cash_movements(id bigserial PRIMARY KEY, member_id integer NOT NULL REFERENCES members(id), month text NOT NULL, allocation_month text NOT NULL, amount bigint NOT NULL CHECK(amount<>0), created_at timestamptz, legacy boolean NOT NULL DEFAULT false);
INSERT INTO cash_movements(member_id,month,allocation_month,amount,legacy)
SELECT member_id,month,month,amount,true FROM payments WHERE amount<>0 AND NOT EXISTS (SELECT 1 FROM cash_movements);
CREATE OR REPLACE FUNCTION olympus_cash_delta() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE delta bigint;
BEGIN
 delta := NEW.amount - CASE WHEN TG_OP='INSERT' THEN 0 ELSE OLD.amount END;
 IF delta<>0 THEN INSERT INTO cash_movements(member_id,month,allocation_month,amount,created_at) VALUES(NEW.member_id,to_char(now() AT TIME ZONE 'Europe/Paris','YYYY-MM'),NEW.month,delta,now()); END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS olympus_cash_delta ON payments;
CREATE TRIGGER olympus_cash_delta AFTER INSERT OR UPDATE OF amount ON payments FOR EACH ROW EXECUTE FUNCTION olympus_cash_delta();
GRANT SELECT,INSERT ON cash_movements TO olympus;
GRANT USAGE,SELECT ON SEQUENCE cash_movements_id_seq TO olympus;
GRANT SELECT,INSERT ON payment_history,gift_history TO olympus;
GRANT SELECT,INSERT,UPDATE,DELETE ON gifts TO olympus;
GRANT USAGE,SELECT ON SEQUENCE payment_history_id_seq,gift_history_id_seq TO olympus;
COMMIT;
