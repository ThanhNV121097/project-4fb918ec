-- Removes exactly the seeded ids; records the owner added since stay.
DELETE FROM reviews WHERE id IN ('r-linh', 'r-hannah', 'r-quan', 'r-mai', 'r-thao', 'r-daniel', 'r-ngan', 'r-phuong', 'r-trang', 'r-vy', 'r-julia', 'r-hanh', 'r-khoi', 'r-elise', 'r-tuan', 'r-anh', 'r-ly', 'r-minh', 'r-chau', 'r-tom', 'r-hoa', 'r-ben', 'r-diep', 'r-chris');
DELETE FROM plans WHERE id IN ('single-visit', 'care-set-3', 'care-set-6');
DELETE FROM gallery WHERE id IN ('g-hands', 'g-lotus', 'g-room', 'g-scalp', 'g-herbs', 'g-stones', 'g-foot', 'g-pond', 'g-shelf');
DELETE FROM faqs WHERE id IN ('how-to-book', 'cancel', 'pay', 'confirmed', 'late', 'choose-therapist', 'gap', 'pregnant');
DELETE FROM settings WHERE id = 'spa';
DELETE FROM therapists WHERE id IN ('lan-anh', 'minh-thu', 'hoang-yen', 'quoc-bao', 'ha-vo', 'ngoc-mai');
DELETE FROM treatments WHERE id IN ('signature-lotus-facial', 'herbal-compress-massage', 'aroma-body-massage', 'herbal-hair-wash', 'herbal-clarifying-facial', 'jade-gua-sha-glow', 'hot-stone-massage', 'neck-shoulder-release', 'scalp-detox-head-spa', 'head-face-ritual', 'ginger-foot-ritual', 'herbal-steam-scrub');
DELETE FROM categories WHERE id IN ('facial', 'body', 'hair', 'herbal');
