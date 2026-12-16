-- Helpers the record tables lean on: the overlap backstop's extension, the
-- accent-and-case-folding function the search uses, and the booking numbers.

-- A hosted database may not let this login create the extension. The booking
-- story's advisory-lock transaction is the real rule; the exclusion constraint
-- is only its backstop, so a refusal here must not stop the server booting.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS btree_gist;
EXCEPTION WHEN insufficient_privilege OR undefined_file OR feature_not_supported THEN
  RAISE NOTICE 'btree_gist is not available: the bookings overlap backstop is skipped';
END
$$;

-- fold_text('GỘI ĐẦU') = 'goi dau'. The two literals are the same length: each
-- Vietnamese letter with a mark is followed, in the same place, by its plain letter.
CREATE FUNCTION fold_text(text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT translate(
    lower(normalize($1, NFC)),
    'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ',
    'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd')
$$;

CREATE SEQUENCE booking_number_seq START WITH 1001 MINVALUE 1001;
