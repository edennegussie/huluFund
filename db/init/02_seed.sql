INSERT INTO categories (slug, name_en, name_am, name_om, description_en, icon, sort_order) VALUES
  ('medical', 'Medical', 'ሕክምና', 'Fayyaa', 'Medical bills and health emergencies', 'heart-pulse', 1),
  ('emergency', 'Emergency', 'አደጋ', 'Balaa Tasaa', 'Urgent crisis support', 'alert', 2),
  ('education', 'Education', 'ትምህርት', 'Barnoota', 'School fees and learning support', 'book', 3),
  ('memorial', 'Memorial', 'መታሰቢያ', 'Yaadannoo', 'Funeral and remembrance costs', 'candle', 4),
  ('animals', 'Animals', 'እንስሳት', 'Bineensota', 'Pets and animal rescue', 'paw', 5),
  ('business', 'Business', 'ንግድ', 'Daldala', 'Small business and startups', 'briefcase', 6),
  ('community', 'Community', 'ማህበረሰብ', 'Hawaasa', 'Neighborhood and community projects', 'users', 7),
  ('creative', 'Creative', 'ፈጠራ', 'Uumama', 'Arts, music, and creative work', 'palette', 8),
  ('family', 'Family', 'ቤተሰብ', 'Maatii', 'Family support and celebrations', 'home', 9),
  ('corridor-development', 'Corridor Development', 'የኮሪዶር ልማት', 'Guddina Kooriidooraa', 'Corridor and infrastructure development projects', 'map', 10),
  ('church', 'Church', 'ቤተ ክርስቲያን', 'Waldaa Kiristaanaa', 'Church buildings, ministries, and congregations', 'church', 11),
  ('mosque', 'Mosque', 'መስጊድ', 'Masjiida', 'Mosque buildings, communities, and faith projects', 'mosque', 12),
  ('non-profit', 'Non-profit', 'ለትርፍ ያልተቋቋመ', 'Dhaabbata Bu''aa Hin Barbaadne', 'Non-profit and charitable organizations', 'heart-handshake', 13),
  ('other', 'Other', 'ሌላ', 'Kan biroo', 'Everything else', 'sparkles', 14)
ON CONFLICT (slug) DO NOTHING;
