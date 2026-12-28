CREATE TABLE IF NOT EXISTS venues (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('banquet', 'hotel', 'restaurant')),
  location TEXT NOT NULL,
  description TEXT NOT NULL,
  price INTEGER NOT NULL,
  price_unit TEXT NOT NULL,
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.8,
  image TEXT NOT NULL,
  features TEXT[] NOT NULL DEFAULT '{}',
  capacity INTEGER NOT NULL DEFAULT 80 CHECK (capacity > 0)
);

CREATE TABLE IF NOT EXISTS bookings (
  id BIGSERIAL PRIMARY KEY,
  confirmation_code TEXT UNIQUE NOT NULL,
  venue_id INTEGER NOT NULL REFERENCES venues(id),
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  booking_date DATE NOT NULL,
  check_out DATE,
  time_slot TEXT NOT NULL,
  guests INTEGER NOT NULL DEFAULT 1 CHECK (guests > 0),
  rooms INTEGER NOT NULL DEFAULT 0 CHECK (rooms >= 0),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE venues ADD COLUMN IF NOT EXISTS capacity INTEGER NOT NULL DEFAULT 80 CHECK (capacity > 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS check_out DATE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS rooms INTEGER NOT NULL DEFAULT 0 CHECK (rooms >= 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline'));
DROP INDEX IF EXISTS bookings_one_active_slot;
CREATE INDEX IF NOT EXISTS bookings_active_by_venue_date
  ON bookings (venue_id, booking_date) WHERE status = 'confirmed';

INSERT INTO venues (slug,name,category,location,description,price,price_unit,rating,image,features) VALUES
('the-glasshouse','The Glasshouse','banquet','Bageshwar town, Uttarakhand','A sunlit, open-plan space for the moments you’ll remember forever.','45000','day',4.9,'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1200&q=85',ARRAY['Up to 250 guests','Indoor & lawn','In-house catering']),
('garden-court','Garden Court','banquet','Garur, Bageshwar district','A leafy garden venue with warm lights and a relaxed, celebratory feel.','38000','day',4.8,'https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?auto=format&fit=crop&w=1200&q=85',ARRAY['Up to 180 guests','Outdoor garden','Parking included']),
('copper-room','The Copper Room','banquet','Bageshwar town, Uttarakhand','A modern, intimate hall made for milestones, meetups, and everything between.','28000','day',4.7,'https://images.unsplash.com/photo-1511795409834-ef04bbd61622?auto=format&fit=crop&w=1200&q=85',ARRAY['Up to 120 guests','AV equipment','Custom menus']),
('the-terrace-house','The Terrace House','hotel','Bageshwar town, Uttarakhand','A quiet place to stay in Bageshwar town.','6800','night',4.9,'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=85',ARRAY['Guest rooms','Breakfast included','Free cancellation']),
('palm-and-pine','Palm & Pine Retreat','hotel','Kausani, Uttarakhand','Slow mornings, generous rooms, and a little more room to breathe.','5200','night',4.8,'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1200&q=85',ARRAY['Garden view','Spa access','Breakfast included']),
('atelier-stay','Atelier Stay','hotel','Baijnath, Bageshwar district','A design-forward boutique stay tucked into one of the city’s best neighbourhoods.','4200','night',4.7,'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1200&q=85',ARRAY['Boutique rooms','Cafe downstairs','Free Wi-Fi']),
('olive-and-oak','Olive & Oak','restaurant','Garur, Bageshwar district','Seasonal plates, thoughtful pours, and a table with your name on it.','1200','person',4.9,'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=85',ARRAY['European','Outdoor seating','Vegetarian friendly']),
('little-ginger','Little Ginger','restaurant','Bageshwar town, Uttarakhand','Bright, bold flavours made for passing around the table.','850','person',4.8,'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1200&q=85',ARRAY['Asian fusion','Family friendly','Vegan options']),
('blue-door-cafe','Blue Door Cafe','restaurant','Kausani, Uttarakhand','Your neighbourhood favourite for unhurried brunch and good coffee.','650','person',4.7,'https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=1200&q=85',ARRAY['Brunch','Coffee & bakes','Pet friendly'])
ON CONFLICT (slug) DO NOTHING;

UPDATE venues SET capacity=CASE category
  WHEN 'banquet' THEN CASE slug WHEN 'the-glasshouse' THEN 250 WHEN 'garden-court' THEN 180 ELSE 120 END
  WHEN 'hotel' THEN 24
  ELSE 90
END;
