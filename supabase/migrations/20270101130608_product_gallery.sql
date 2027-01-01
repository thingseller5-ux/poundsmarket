CREATE TABLE poundsmarket.product_images (
  id text PRIMARY KEY,
  product_id integer NOT NULL REFERENCES poundsmarket.products(id) ON DELETE CASCADE,
  variant_id integer REFERENCES poundsmarket.variants(id) ON DELETE SET NULL,
  position integer NOT NULL CHECK (position >= 0),
  alt text NOT NULL DEFAULT '' CHECK (length(alt) <= 160),
  contents bytea NOT NULL CHECK (octet_length(contents) BETWEEN 1 AND 2097152)
);

CREATE INDEX product_images_order ON poundsmarket.product_images(product_id, position, id);
REVOKE ALL ON poundsmarket.product_images FROM PUBLIC, anon, authenticated;
