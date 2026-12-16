-- The records the owner approved in the design, exactly as the design held them.
-- One statement per table, plain literals, in the file's order (position 0, 1, 2 ...).
-- Nothing here touches the bookings table: visitors make those.

INSERT INTO categories (id, name, blurb, position, source, updated_at) VALUES
  ('facial', 'Facial care', 'Cleansing, masks and massage for the face, gentle on skin that lives in the heat.', 0, 'owner', '2026-12-01T09:00:00+07:00'),
  ('body', 'Body massage', 'Oil, stones and steady hands, from a light hour to a deep ninety minutes.', 1, 'owner', '2026-12-01T09:00:00+07:00'),
  ('hair', 'Hair wash', 'Gội đầu dưỡng sinh, the Vietnamese herbal head wash: herbal water, scalp pressure and time to do nothing.', 2, 'owner', '2026-12-01T09:00:00+07:00'),
  ('herbal', 'Herbal rituals', 'Vietnamese herbs, warmed and pressed: compresses, soaks and steam.', 3, 'owner', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO treatments (id, tint, name, category, summary, minutes, price, minutes_long, price_long, popular, status, description, steps, herbs, good_for, aftercare, image, image_back, image_detail, invented, position, source, updated_at) VALUES
  ('signature-lotus-facial', 1, 'Signature Lotus Facial', 'facial', 'A six-step facial built around white lotus, for tired or dull skin.', 60, 590000, 90, 790000, true, 'live',
   'Our house facial. A slow double cleanse, a fine rice-bran polish and a white-lotus mask, with a lifting massage in between. Skin leaves calm, soft and lit from within, with nothing harsh and no extractions.',
   ARRAY['Skin reading: Your therapist looks at your skin and asks what you want from the hour.', 'Double cleanse: Warm oil lifts make-up and sunscreen, then a gel cleanse.', 'Steam and polish: Warm towel steam, then a fine rice-bran polish.', 'Lotus mask: A white-lotus clay mask goes on while your hands and shoulders are massaged.', 'Lifting massage: Upward strokes along the jaw, the cheeks and the brow.', 'Hot towel and serum: The mask comes off with warm towels, then serum and moisturiser.'],
   ARRAY['White lotus extract', 'Rice bran', 'Jasmine water', 'Aloe vera'],
   ARRAY['Dull or tired skin', 'Dry, dehydrated skin', 'A first facial', 'Before an event'],
   'Come with a clean face if you can. Skip strong acids the night before, and wear sunscreen for the rest of the day.',
   '/images/use-signature-lotus-facial.webp', '/images/treatments-signature-lotus-facial.webp', '', ARRAY[]::text[], 0, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('herbal-compress-massage', 3, 'Herbal Compress Massage', 'herbal', 'Warm cloth pouches of lemongrass, ginger and turmeric rolled over back and legs.', 90, 720000, 0, 0, false, 'live',
   'A Vietnamese herbal ritual. Pouches packed with lemongrass, ginger, turmeric and camphor leaf are steamed, then pressed and rolled along tight muscles, with slow oil work between rounds. Deeply warming, and good after long hours on your feet or at a desk.',
   ARRAY['Warm-up: Back and legs are oiled and loosened with long strokes.', 'First compress: Steamed pouches are pressed along the spine and shoulders.', 'Roll and release: The pouches are rolled over thighs, calves and feet.', 'Second compress: Fresh pouches return to the knots your therapist found.', 'Rest: A warm towel and a cup of ginger tea.'],
   ARRAY['Lemongrass', 'Ginger', 'Turmeric', 'Camphor leaf', 'Lime peel'],
   ARRAY['A stiff back and shoulders', 'Cold-weather aches', 'Long days on your feet'],
   'Drink water afterwards. Tell us first if you have a skin rash, a fever or are pregnant.',
   '/images/ref/use-herbal-compress-massage.webp', '/images/use-herbal-compress-massage.webp', '', ARRAY[]::text[], 1, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('aroma-body-massage', 2, 'Aroma Body Massage', 'body', 'Slow, flowing strokes with warm oil: the classic full-body hour.', 60, 480000, 90, 680000, true, 'live',
   'A full-body massage with warm plant oil, from the shoulders to the feet. You set the pressure, from feather-light to firm, and choose the oil: frangipani, lemongrass or unscented.',
   ARRAY['Choose your oil: Frangipani, lemongrass or unscented.', 'Back and shoulders: Long strokes and kneading, face down.', 'Legs and feet: Each leg is worked from the thigh to the sole.', 'Arms and hands: Slow pressure along both arms.', 'Neck and scalp: Finished with the neck, the scalp and a warm towel.'],
   ARRAY['Cold-pressed coconut oil', 'Frangipani', 'Lemongrass oil'],
   ARRAY['Stress', 'Poor sleep', 'Anyone new to massage'],
   'Take the evening slowly and drink water. Tell your therapist about any injury before you start.',
   '/images/use-aroma-body-massage.webp', '/images/treatments-aroma-body-massage.webp', '', ARRAY[]::text[], 2, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('herbal-hair-wash', 4, 'Herbal Hair Wash Ritual', 'hair', 'Gội đầu dưỡng sinh: a soapberry (bồ kết) rinse, scalp acupressure and a long massage.', 60, 350000, 90, 480000, true, 'live',
   'The Vietnamese head wash, done slowly. Warm bồ kết (soapberry) water, a scalp massage along the pressure points, a conditioning rinse and a blow-dry. It leaves the scalp clean and the mind quiet.',
   ARRAY['Comb and check: Hair is combed out and the scalp is looked at.', 'First wash: Warm soapberry (bồ kết) water and a gentle shampoo.', 'Pressure points: Fingertip massage from the forehead to the nape.', 'Herbal rinse: A rinse of pomelo peel and lemongrass.', 'Conditioner and neck: The conditioner sits while the neck and shoulders are eased.', 'Blow-dry: Dried and combed out, ready to leave.'],
   ARRAY['Bồ kết (soapberry)', 'Pomelo peel', 'Lemongrass', 'Ginger'],
   ARRAY['Tension headaches', 'An oily scalp', 'Long screen days'],
   'Allow 15 extra minutes if your hair is long or thick. Colour-treated hair is fine.',
   '/images/use-herbal-hair-wash.webp', '/images/treatments-herbal-hair-wash.webp', '', ARRAY[]::text[], 3, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('herbal-clarifying-facial', 2, 'Herbal Clarifying Facial', 'facial', 'Perilla (tía tô) and fish mint (diếp cá) for blemish-prone skin, with careful, gentle extractions.', 60, 520000, 90, 700000, false, 'live',
   'Perilla (tía tô) and fish mint (diếp cá) have calmed spots in Vietnamese kitchens for generations. This facial cleanses deeply, clears congestion with careful hands and finishes with a cooling herbal mask.',
   ARRAY['Deep cleanse: Oil, then gel, then a warm towel.', 'Steam: Herbal steam opens the skin.', 'Extractions: Only where needed, and never forced.', 'Herbal mask: Perilla (tía tô) and fish mint (diếp cá), left on for ten minutes.', 'Calming massage: Slow strokes while the mask works.', 'Toner and sunscreen: A light finish that will not clog.'],
   ARRAY['Tía tô (perilla)', 'Diếp cá (fish mint)', 'Green tea', 'Tea tree'],
   ARRAY['Blemish-prone skin', 'An oily T-zone', 'Skin after a humid month'],
   'Keep make-up off for the evening. Redness fades within a few hours.',
   '/images/use-herbal-clarifying-facial.webp', '/images/treatments-herbal-clarifying-facial.webp', '', ARRAY[]::text[], 4, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('jade-gua-sha-glow', 4, 'Jade Gua Sha Glow', 'facial', 'A sculpting face massage with cool jade, and no heavy products left on the skin.', 60, 480000, 0, 0, false, 'live',
   'A facial built around a cool jade stone and light, steady strokes. It drains puffiness, eases a clenched jaw and wakes up tired eyes. A gentle cleanse and a hydrating mask frame it; nothing aggressive.',
   ARRAY['Cleanse: A light cleanse and a warm towel.', 'Oil: Camellia oil for glide.', 'Jade work: Up and out along the jaw, cheeks and forehead.', 'Eyes and brow: Small, slow circles around the eye.', 'Hydrating mask: Rose water mask while the neck is massaged.', 'Finish: Mist and moisturiser.'],
   ARRAY['Jade stone', 'Camellia oil', 'Rose water'],
   ARRAY['Puffy mornings', 'Jaw tension', 'Skin that looks flat'],
   'Drink water. Results are best when the facial is repeated every three to four weeks.',
   '/images/ref/use-jade-gua-sha-glow.webp', '/images/ref/treatments-jade-gua-sha-glow.webp', '', ARRAY[]::text[], 5, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('hot-stone-massage', 3, 'Hot Stone Massage', 'body', 'Warm basalt stones set along the spine and used to carry the strokes.', 90, 780000, 0, 0, true, 'live',
   'Smooth basalt stones are warmed in water and placed along the back, then used in the massage itself. The heat lets the pressure go deeper without being harder. A good choice for cold mornings and deep tiredness.',
   ARRAY['Warm the stones: Basalt stones are heated in water to a comfortable warmth.', 'Back: Stones along the spine, then long strokes with oil.', 'Legs: Stones carry the strokes from hip to ankle.', 'Front: Face up, with a warm stone in each palm.', 'Feet and rest: Finished with a slow foot massage.'],
   ARRAY['Basalt stones', 'Warm plant oil'],
   ARRAY['Deep tiredness', 'A tight lower back', 'Cold or air-conditioned days'],
   'Tell us if you are sensitive to heat, pregnant, or have a heart condition.',
   '/images/use-hot-stone-massage.webp', '/images/treatments-hot-stone-massage.webp', '', ARRAY[]::text[], 6, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('neck-shoulder-release', 1, 'Neck, Shoulder & Back Release', 'body', 'Firm, focused work on the upper back, finished with a hot herbal pack.', 60, 420000, 0, 0, false, 'live',
   'For the shoulders that sit up near your ears by Thursday. Firm pressure along the neck, shoulder blades and upper back, with stretches and a hot herbal pack at the end. Clothes stay on if you prefer.',
   ARRAY['Where it hurts: Five minutes to find the knots.', 'Warm-up: Hot herbal pack across the shoulders.', 'Release: Thumb work along the neck and shoulder blades.', 'Stretch: Gentle stretches for the neck and arms.', 'Pack and rest: A last hot pack while you breathe.'],
   ARRAY['Ginger', 'Camphor leaf', 'Lemongrass'],
   ARRAY['Desk work', 'Phone neck', 'Tension headaches'],
   'Keep the shoulders warm and move around every hour for the rest of the day.',
   '/images/use-neck-shoulder-release.webp', '/images/treatments-neck-shoulder-release.webp', '', ARRAY[]::text[], 7, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('scalp-detox-head-spa', 4, 'Scalp Detox Head Spa', 'hair', 'A deeper wash with a salt scrub and a warm compress for a heavy, oily scalp.', 60, 420000, 90, 560000, false, 'live',
   'For a scalp that feels heavy after heat, styling or a stressful month. A sea-salt scrub lifts build-up, a warm compress opens the skin and a long massage brings the colour back.',
   ARRAY['Scalp check: A close look at the scalp, so we use the right products.', 'Gentle scrub: Sea salt and tea tree, worked in sections.', 'Warm compress: A hot towel over the head and neck.', 'Soapberry rinse: A bồ kết herbal rinse removes everything.', 'Long massage: Slow pressure from the crown to the nape.', 'Dry: Blow-dried and combed out.'],
   ARRAY['Sea salt', 'Bồ kết (soapberry)', 'Tea tree'],
   ARRAY['An oily or flaky scalp', 'Heavy styling', 'Heat and humidity'],
   'Avoid washing again for a day. Tell us about any open skin on the scalp first.',
   '/images/use-scalp-detox-head-spa.webp', '/images/treatments-scalp-detox-head-spa.webp', '', ARRAY[]::text[], 8, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('head-face-ritual', 1, 'Head & Face Ritual', 'hair', 'A herbal hair wash and a face cleanse in one 90-minute sitting.', 90, 590000, 0, 0, false, 'live',
   'For the day you have time for one visit and want both. A herbal hair wash is followed by a deep facial cleanse, a rice-bran mask and a neck and shoulder massage.',
   ARRAY['Hair wash: Warm soapberry (bồ kết) water and a scalp massage.', 'Face cleanse: A double cleanse and a gentle polish.', 'Rice-bran mask: Mask on while the shoulders are massaged.', 'Finish: Serum, moisturiser and a blow-dry.'],
   ARRAY['Bồ kết (soapberry)', 'Rice bran', 'Aloe vera'],
   ARRAY['A busy week', 'Before travel', 'A first visit to us'],
   'Nothing special. Your hair leaves dry and your skin leaves ready for make-up.',
   '/images/use-head-face-ritual.webp', '/images/treatments-head-face-ritual.webp', '', ARRAY[]::text[], 9, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('ginger-foot-ritual', 2, 'Ginger & Lemongrass Foot Ritual', 'herbal', 'A warm herbal foot soak, a scrub and reflexology for tired legs.', 60, 390000, 0, 0, false, 'live',
   'Feet are soaked in warm water with sliced ginger and lemongrass, scrubbed, then pressed point by point along the soles. The calves and knees are massaged last.',
   ARRAY['Soak: Warm water with ginger and lemongrass.', 'Scrub: A salt scrub for heels and soles.', 'Reflexology: Thumb pressure along the sole and the toes.', 'Calves and knees: Slow strokes up to the knee.', 'Warm towel: Feet wrapped and left to rest.'],
   ARRAY['Ginger', 'Lemongrass', 'Sea salt'],
   ARRAY['Swollen feet', 'A day of walking', 'Cold feet at night'],
   'Wear open shoes if you can. Tell us about cuts or any skin condition on the feet first.',
   '/images/use-ginger-foot-ritual.webp', '/images/treatments-ginger-foot-ritual.webp', '', ARRAY[]::text[], 10, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('herbal-steam-scrub', 3, 'Herbal Steam & Body Scrub', 'herbal', 'A herbal steam, a salt-and-herb scrub and a cooling rinse for smooth skin.', 90, 690000, 0, 0, false, 'live',
   'A steam of lemongrass and pandan, a scrub with sea salt and ground herbs, and a cool rinse and body lotion. Good after sun and wind, and the best preparation for a massage.',
   ARRAY['Herbal steam: Ten minutes in the steam with lemongrass and pandan.', 'Scrub: Sea salt and ground herbs, worked over the whole body.', 'Rinse: A warm then cool rinse.', 'Lotion: A coconut and aloe body lotion.', 'Tea: Cool pandan tea to finish.'],
   ARRAY['Lemongrass', 'Pandan leaf', 'Sea salt', 'Aloe vera'],
   ARRAY['Skin after sun and wind', 'Rough elbows and knees', 'Before a massage'],
   'Skip shaving for the day. Tell us if your skin is sunburnt, as we will change the scrub.',
   '/images/use-herbal-steam-scrub.webp', '/images/treatments-herbal-steam-scrub.webp', '', ARRAY[]::text[], 11, 'assumed', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO therapists (id, name, role, bio, joined, categories, status, days, shift_start, shift_end, days_off, invented, position, source, updated_at) VALUES
  ('lan-anh', 'Nguyễn Lan Anh', 'Senior facial therapist', 'Here since the first week. Slow hands, a quiet room, and every step explained first.', 2019, ARRAY['facial', 'herbal'], 'live', ARRAY['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], '09:00', '17:00', ARRAY['2026-12-24'], ARRAY[]::text[], 0, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('minh-thu', 'Trần Minh Thư', 'Facial and herbal therapist', 'Trained in Huế, known for her gua sha work. Takes the evening shifts.', 2021, ARRAY['facial', 'herbal'], 'live', ARRAY['tue', 'wed', 'thu', 'fri', 'sat', 'sun'], '13:00', '21:00', ARRAY[]::text[], ARRAY[]::text[], 1, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('hoang-yen', 'Lê Hoàng Yến', 'Body massage therapist', 'Firm, patient hands. Guests ask for her when a back has gone stiff.', 2019, ARRAY['body', 'herbal'], 'live', ARRAY['mon', 'tue', 'thu', 'fri', 'sat', 'sun'], '09:00', '17:00', ARRAY[]::text[], ARRAY[]::text[], 2, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('quoc-bao', 'Phạm Quốc Bảo', 'Body and hot stone therapist', 'Our deep-pressure specialist, and the one who warms the stones. Works late shifts.', 2022, ARRAY['body'], 'live', ARRAY['mon', 'wed', 'thu', 'fri', 'sat', 'sun'], '13:00', '21:00', ARRAY['2026-12-31'], ARRAY[]::text[], 3, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('ha-vo', 'Võ Thị Hà', 'Hair wash and scalp therapist', 'Boils her own bồ kết (soapberry) each Sunday. Knows which scalp wants a long wash.', 2020, ARRAY['hair', 'facial'], 'live', ARRAY['mon', 'tue', 'thu', 'fri', 'sat', 'sun'], '11:00', '21:00', ARRAY[]::text[], ARRAY[]::text[], 4, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('ngoc-mai', 'Đặng Ngọc Mai', 'Herbal ritual therapist', 'Grew up with her grandmother''s herb garden in Quảng Nam. Runs the soaks, steam and scrubs.', 2023, ARRAY['herbal', 'hair', 'body'], 'live', ARRAY['mon', 'wed', 'thu', 'fri', 'sat', 'sun'], '09:00', '17:00', ARRAY[]::text[], ARRAY[]::text[], 5, 'assumed', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO reviews (id, name, treatment, rating, date, body, invented, position, source, updated_at) VALUES
  ('r-linh', 'Linh', 'signature-lotus-facial', 5, '2026-11-18', 'I came with skin that had given up after a rainy month. A quiet room, no hard sell, and my face looked rested for days.', ARRAY[]::text[], 0, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-hannah', 'Hannah', 'signature-lotus-facial', 5, '2026-10-30', 'Visiting from Melbourne. The lotus mask smelled lovely and Lan Anh explained every step. I booked again for the week after.', ARRAY[]::text[], 1, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-quan', 'Quân', 'herbal-compress-massage', 5, '2026-11-22', 'My back was stiff from months of driving. The warm pouches did what two visits to a physio had not.', ARRAY[]::text[], 2, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-mai', 'Mai', 'herbal-compress-massage', 4, '2026-09-14', 'Very warm, very herbal. I asked for less heat on my legs halfway through and it was changed straight away.', ARRAY[]::text[], 3, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-thao', 'Thảo', 'aroma-body-massage', 5, '2026-12-02', 'A plain, good massage. The pressure was exactly what I asked for and I slept for eight hours.', ARRAY[]::text[], 4, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-daniel', 'Daniel', 'aroma-body-massage', 5, '2026-10-08', 'Booked online at lunch, massage at five. Easy, clean and a fair price.', ARRAY[]::text[], 5, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-ngan', 'Ngân', 'herbal-hair-wash', 5, '2026-11-27', 'I have had head washes all over Đà Nẵng. This one is slower, and the bồ kết (soapberry) water is the real thing.', ARRAY[]::text[], 6, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-phuong', 'Phương', 'herbal-hair-wash', 5, '2026-11-05', 'I fell asleep during the scalp massage. My hair felt light for the whole week.', ARRAY[]::text[], 7, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-trang', 'Trang', 'herbal-clarifying-facial', 4, '2026-10-19', 'My skin calmed down within two days. A little redness afterwards, which they had warned me about.', ARRAY[]::text[], 8, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-vy', 'Vy', 'herbal-clarifying-facial', 5, '2026-12-05', 'The extractions were careful, not painful. The herbal mask smelled like my grandmother''s kitchen.', ARRAY[]::text[], 9, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-julia', 'Julia', 'jade-gua-sha-glow', 5, '2026-11-11', 'My jaw was clenched after a week of deadlines. It was the first time in months that it let go.', ARRAY[]::text[], 10, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-hanh', 'Hạnh', 'jade-gua-sha-glow', 4, '2026-09-29', 'Lovely and gentle. I wanted it to be longer, so next time I will book a facial to go with it.', ARRAY[]::text[], 11, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-khoi', 'Khôi', 'hot-stone-massage', 5, '2026-11-30', 'Heat and the right pressure together. Bảo found a knot I did not know I had.', ARRAY[]::text[], 12, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-elise', 'Elise', 'hot-stone-massage', 5, '2026-10-23', 'Worth the full 90 minutes. I walked out slowly and happily.', ARRAY[]::text[], 13, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-tuan', 'Tuấn', 'neck-shoulder-release', 4, '2026-11-14', 'Firm and to the point. I work at a screen all day and left with my shoulders back where they belong.', ARRAY[]::text[], 14, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-anh', 'Anh', 'neck-shoulder-release', 5, '2026-12-08', 'The hot herbal pack is the best part. I booked the same slot for the following week.', ARRAY[]::text[], 15, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-ly', 'Ly', 'scalp-detox-head-spa', 5, '2026-10-12', 'My scalp felt tight and oily after the summer. Afterwards it felt clean, not stripped.', ARRAY[]::text[], 16, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-minh', 'Minh', 'scalp-detox-head-spa', 4, '2026-11-03', 'The salt scrub is stronger than I expected. Ask for it lighter if your scalp is sensitive.', ARRAY[]::text[], 17, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-chau', 'Châu', 'head-face-ritual', 5, '2026-11-20', 'Perfect for the morning before a flight. Hair, face and shoulders all done in one go.', ARRAY[]::text[], 18, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-tom', 'Tom', 'head-face-ritual', 5, '2026-09-21', 'I doubted that a hair wash could take 90 minutes. I do not doubt it now.', ARRAY[]::text[], 19, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-hoa', 'Hoa', 'ginger-foot-ritual', 5, '2026-12-10', 'After a day on my feet at the market this was exactly right. The smell of ginger stays with you.', ARRAY[]::text[], 20, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-ben', 'Ben', 'ginger-foot-ritual', 4, '2026-10-27', 'Simple and warm. My feet felt a size smaller afterwards.', ARRAY[]::text[], 21, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-diep', 'Diệp', 'herbal-steam-scrub', 5, '2026-11-08', 'The steam and scrub left my skin soft for days. The cool pandan tea at the end was a nice touch.', ARRAY[]::text[], 22, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('r-chris', 'Chris', 'herbal-steam-scrub', 5, '2026-10-02', 'I came after two weeks at the beach. My skin has never been this smooth.', ARRAY[]::text[], 23, 'assumed', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO plans (id, name, tagline, visits, minutes, price, valid_days, perks, best_for, featured, invented, position, source, updated_at) VALUES
  ('single-visit', 'Single visit', 'One treatment, when you want it. No set to buy.', 1, 60, 480000, 0, ARRAY['A 60-minute treatment of your choice', 'Your choice of therapist', 'Book and cancel online'], 'Trying us for the first time', false, ARRAY[]::text[], 0, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('care-set-3', 'Care set of 3', 'Three visits over two months, one a fortnight.', 3, 60, 1290000, 60, ARRAY['Three 60-minute treatments of your choice', 'Your choice of therapist', 'Book and cancel online', 'Share one visit with a friend'], 'A facial or a back that wants more than one visit', false, ARRAY[]::text[], 1, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('care-set-6', 'Care set of 6', 'Six visits over four months, the best price per visit.', 6, 60, 2400000, 120, ARRAY['Six 60-minute treatments of your choice', 'Your choice of therapist', 'Book and cancel online', 'Share two visits with a friend', 'One free upgrade to 90 minutes'], 'Regulars, and anyone who lives nearby', true, ARRAY[]::text[], 2, 'assumed', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO gallery (id, image, caption, kind, featured, invented, position, source, updated_at) VALUES
  ('g-hands', '/images/gallery-3.webp', 'Warm oil, slow hands', 'treatment', true, ARRAY['caption'], 0, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-lotus', '/images/gallery-1.webp', 'Sen, the white lotus we are named after', 'herbs', true, ARRAY['caption'], 1, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-room', '/images/gallery-4.webp', 'A treatment room, made up for the next guest', 'space', false, ARRAY['caption'], 2, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-scalp', '/images/gallery-6.webp', 'The scalp massage that comes with every hair wash', 'treatment', true, ARRAY['caption'], 3, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-herbs', '/images/gallery-2.webp', 'Kitchen herbs and roots, before they are boiled or steamed', 'herbs', false, ARRAY['caption'], 4, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-stones', '/images/gallery-8.webp', 'Basalt stones, warming for the next guest', 'treatment', false, ARRAY['caption'], 5, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-foot', '/images/gallery-5.webp', 'A warm foot soak with flowers, before the ginger foot ritual', 'treatment', false, ARRAY['caption'], 6, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-pond', '/images/gallery-7.webp', 'Lotus in bloom, the flower behind our name', 'herbs', false, ARRAY['caption'], 7, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('g-shelf', '/images/gallery-9.webp', 'Basil, oils and a mortar, ground fresh for the day', 'herbs', false, ARRAY['caption'], 8, 'assumed', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO faqs (id, question, answer, invented, position, source, updated_at) VALUES
  ('how-to-book', 'How do I book?', 'Choose a treatment, a therapist and a free time on the booking page. You sign in at the last step, so that you can see and cancel your booking later.', ARRAY[]::text[], 0, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('cancel', 'How late can I cancel?', 'Up to four hours before your start time, from your account. Inside four hours, call or message us and we will do what we can.', ARRAY[]::text[], 1, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('pay', 'When do I pay?', 'At the spa, after your treatment. Nothing is paid online and nothing is taken when you book.', ARRAY[]::text[], 2, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('confirmed', 'Is my booking confirmed straight away?', 'Yes. When you press confirm the time is yours, and it shows in your account at once.', ARRAY[]::text[], 3, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('late', 'What if I am late?', 'We hold your time for 15 minutes. After that your treatment is shortened, so the next guest is not kept waiting.', ARRAY[]::text[], 4, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('choose-therapist', 'Can I choose my therapist?', 'Yes. Pick a person, or choose Any available and we give you whoever is free at that time.', ARRAY[]::text[], 5, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('gap', 'Why are some times missing?', 'Each therapist has 15 minutes between two guests to reset the room, and starts a treatment only if it can finish before the end of their shift.', ARRAY[]::text[], 6, 'assumed', '2026-12-01T09:00:00+07:00'),
  ('pregnant', 'Can I come if I am pregnant?', 'Often yes. Tell us when you book. Some treatments are changed or left out, and a few need your doctor''s okay first.', ARRAY[]::text[], 7, 'assumed', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO settings (id, open, close, slot_step, buffer_minutes, lead_minutes, days_ahead, cancel_hours, auto_confirm, invented, position, source, updated_at) VALUES
  ('spa', '09:00', '21:00', 30, 15, 120, 30, 4, true, ARRAY['slot_step', 'buffer_minutes', 'lead_minutes', 'days_ahead', 'cancel_hours', 'auto_confirm'], 0, 'owner', '2026-12-01T09:00:00+07:00')
ON CONFLICT (id) DO NOTHING;
