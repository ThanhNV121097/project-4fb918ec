DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM bookings) THEN
    RAISE EXCEPTION 'bookings is not empty: export it before dropping the table';
  END IF;
END
$$;
DROP TABLE bookings;
