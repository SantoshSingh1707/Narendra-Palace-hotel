import React, { useEffect, useRef, useState } from 'react';
import { getVenues } from './api.js';
import BookingDialog from './BookingDialog.jsx';
import Icon from './Icon.jsx';
import { hospitalityHero, hospitalityTiles, roomPhotos, venuePhotos } from './storefrontImages.js';

const photo = id => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1100&q=85`;
const seed = [
  {id:1,slug:'the-glasshouse',name:'The Glasshouse',category:'banquet',location:'Bageshwar town, Uttarakhand',legacyLocation:'Koramangala, Bengaluru',price:45000,price_unit:'day',rating:4.9,image:photo('photo-1519167758481-83f550bb49b3'),features:['Up to 250 guests','Indoor & lawn','In-house catering']},
  {id:2,slug:'garden-court',name:'Garden Court',category:'banquet',location:'Garur, Bageshwar district',legacyLocation:'Whitefield, Bengaluru',price:38000,price_unit:'day',rating:4.8,image:photo('photo-1464366400600-7168b8af9bc3'),features:['Up to 180 guests','Outdoor garden','Parking included']},
  {id:3,slug:'copper-room',name:'The Copper Room',category:'banquet',location:'Bageshwar town, Uttarakhand',legacyLocation:'Indiranagar, Bengaluru',price:28000,price_unit:'day',rating:4.7,image:photo('photo-1511795409834-ef04bbd61622'),features:['Up to 120 guests','AV equipment','Custom menus']},
  {id:4,slug:'the-terrace-house',name:'The Terrace House',category:'hotel',location:'Bageshwar town, Uttarakhand',legacyLocation:'MG Road, Bengaluru',price:6800,price_unit:'night',rating:4.9,image:photo('photo-1566073771259-6a8506099945'),features:['Guest rooms','Breakfast included','Free cancellation']},
  {id:5,slug:'palm-and-pine',name:'Palm & Pine Retreat',category:'hotel',location:'Kausani, Uttarakhand',legacyLocation:'Sarjapur, Bengaluru',price:5200,price_unit:'night',rating:4.8,image:photo('photo-1571896349842-33c89424de2d'),features:['Garden view','Spa access','Breakfast included']},
  {id:6,slug:'atelier-stay',name:'Atelier Stay',category:'hotel',location:'Baijnath, Bageshwar district',legacyLocation:'Jayanagar, Bengaluru',price:4200,price_unit:'night',rating:4.7,image:photo('photo-1611892440504-42a792e24d32'),features:['Boutique rooms','Cafe downstairs','Free Wi-Fi']},
  {id:7,slug:'olive-and-oak',name:'Olive & Oak',category:'restaurant',location:'Garur, Bageshwar district',legacyLocation:'Indiranagar, Bengaluru',price:1200,price_unit:'person',rating:4.9,image:photo('photo-1414235077428-338989a2e8c0'),features:['European','Outdoor seating','Vegetarian friendly']},
  {id:8,slug:'little-ginger',name:'Little Ginger',category:'restaurant',location:'Bageshwar town, Uttarakhand',legacyLocation:'Koramangala, Bengaluru',price:850,price_unit:'person',rating:4.8,image:photo('photo-1517248135467-4c7edcad34c4'),features:['Asian fusion','Family friendly','Vegan options']},
  {id:9,slug:'blue-door-cafe',name:'Blue Door Cafe',category:'restaurant',location:'Kausani, Uttarakhand',legacyLocation:'Indiranagar, Bengaluru',price:650,price_unit:'person',rating:4.7,image:photo('photo-1559339352-11d035aa65de'),features:['Brunch','Coffee & bakes','Pet friendly']},
];

const sampleVenues = new Map(seed.map(venue => [venue.slug, venue]));

function presentVenue(venue) {
  const sample = sampleVenues.get(venue.slug);
  if (!sample) return venue;

  const usesStockPhoto = !venue.image || venue.image.split('?')[0] === sample.image.split('?')[0];
  const isSample = venue.name === sample.name && usesStockPhoto
    && (venue.location === sample.location || venue.location === sample.legacyLocation);
  if (!isSample) return venue;

  const localPhoto = venuePhotos.get(venue.slug);
  return {
    ...venue,
    ...localPhoto,
    location: sample.location,
    features: venue.location === sample.legacyLocation ? sample.features : venue.features,
    isSample: true,
  };
}

const localPlaces = [
  { name: 'Bageshwar town', summary: 'Bagnath Temple at the meeting of the Saryu and Gomti rivers', url: 'https://uttarakhandtourism.gov.in/destination/bageshwar' },
  { name: 'Baijnath', summary: 'Historic Katyuri temples on the banks of the Gomti', url: 'https://bageshwar.nic.in/tourist-place/baijnath/' },
  { name: 'Kausani', summary: 'Himalayan views and the Anasakti Ashram', url: 'https://bageshwar.nic.in/tourist-place/kausani/' },
  { name: 'Kanda', summary: 'Hill villages and the Bhadrakali Temple', url: 'https://bageshwar.nic.in/tourist-place/kanda/' },
];

const campaigns = {
  hospitality: hospitalityHero,
  furniture: { src: photo('photo-1616486338812-3dadae4b4ace'), alt: 'Furnished living room' },
  electronics: { src: photo('photo-1507473885765-e6ed057f782c'), alt: 'A table lamp with a lit shade' },
};

const categoryTiles = {
  hospitality: hospitalityTiles,
  furniture: [
    ['Sofas & seating', photo('photo-1555041469-a586c61ea9bc')],
    ['Beds & bedroom', roomPhotos.bedroom],
    ['Chairs', photo('photo-1567538096630-e0c55bd6374c')],
    ['Tables', photo('photo-1499933374294-4584851497cc')],
    ['Storage', photo('photo-1594620302200-9a762244a156')],
    ['Everyday pieces', photo('photo-1600210492486-724fe5c67fb0')],
  ],
  electronics: [
    ['Lighting', photo('photo-1507473885765-e6ed057f782c')],
    ['Audio', photo('photo-1608043152269-423dbba4e7e1')],
    ['Kitchen', photo('photo-1495474472287-4d71bcdd2085')],
    ['Air care', photo('photo-1618221195710-dd6b41faaea6')],
    ['Smart home', photo('photo-1558002038-1055907df827')],
    ['Little upgrades', photo('photo-1507473885765-e6ed057f782c')],
  ],
};

const roomTiles = [
  ['Living', photo('photo-1600210492486-724fe5c67fb0')],
  ['Bedroom', roomPhotos.bedroom],
  ['Dining', roomPhotos.dining],
  ['Work & study', photo('photo-1499933374294-4584851497cc')],
  ['Outdoor', roomPhotos.outdoor],
  ['Small spaces', roomPhotos.compact],
];
const productRows = {
  furniture:[
    {name:'Sunday Lounge Chair',location:'Oak frame · Moss weave',price:18900,price_unit:'piece',rating:4.9,image:photo('photo-1567538096630-e0c55bd6374c'),features:['Solid oak','Made to order','2 year care'],tag:'Bestseller'},
    {name:'Slow Morning Sofa',location:'Three seater · Natural linen',price:64900,price_unit:'piece',rating:4.8,image:photo('photo-1555041469-a586c61ea9bc'),features:['Natural linen','Cloud-soft','Free delivery'],tag:'Customer favourite'},
    {name:'Everyday Side Table',location:'Hand-finished ashwood',price:8900,price_unit:'piece',rating:4.7,image:photo('photo-1499933374294-4584851497cc'),features:['Solid ashwood','Easy assembly','Made in India'],tag:'Just right'},
    {name:'Soft Landing Bed',location:'Queen · Warm walnut',price:38900,price_unit:'piece',rating:4.8,image:photo('photo-1505693416388-ac5ce068fe85'),features:['Solid wood','Easy storage','Free delivery'],tag:'New arrival'},
  ],
  electronics:[
    {name:'Aura Table Lamp',location:'Warm light · Dimmable',price:5490,price_unit:'piece',rating:4.9,image:photo('photo-1507473885765-e6ed057f782c'),features:['Soft warm glow','Touch dimmer','2 year warranty'],tag:'Bestseller'},
    {name:'Soundscape Speaker',location:'Room-filling, beautifully clear',price:12900,price_unit:'piece',rating:4.8,image:photo('photo-1608043152269-423dbba4e7e1'),features:['Rich stereo sound','12 hour battery','Bluetooth 5.3'],tag:'Customer favourite'},
    {name:'Brew Ritual Coffee Maker',location:'Pour-over, made simple',price:7990,price_unit:'piece',rating:4.7,image:photo('photo-1495474472287-4d71bcdd2085'),features:['Precision brewing','Reusable filter','Easy clean'],tag:'Just right'},
    {name:'Calm Air Purifier',location:'Quiet comfort for every room',price:15900,price_unit:'piece',rating:4.8,image:photo('photo-1507473885765-e6ed057f782c'),features:['Quiet mode','Room-ready air','2 year warranty'],tag:'New arrival'},
  ]
};

const categories = {
  hospitality: 'Hospitality',
  furniture: 'Furniture',
  electronics: 'Electronics',
};
const venueKinds = { banquet: 'Banquet halls', hotel: 'Hotels & rooms', restaurant: 'Restaurants' };
const heroCopy = {
  hospitality: ['Stay, dine or celebrate in Bageshwar', 'Find banquet halls, hotel rooms and restaurant tables in the Bageshwar area.'],
  furniture: ['Furniture for your home', 'Browse sofas, beds, chairs and tables.'],
  electronics: ['Electronics for everyday use', 'Explore lighting, speakers and kitchen appliances.'],
};
const bookingOptions = [
  { kind: 'banquet', icon: 'calendar', label: 'Banquet halls', detail: 'Morning, evening or full day' },
  { kind: 'hotel', icon: 'bed', label: 'Hotels & rooms', detail: 'Choose dates and room count' },
  { kind: 'restaurant', icon: 'utensils', label: 'Restaurants', detail: 'Choose a time and party size' },
];
const prices = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
});

function Price({ item }) {
  return (
    <span className="price">
      <strong>{prices.format(item.price)}</strong>
      <span> / {item.price_unit}</span>
    </span>
  );
}

function ListingCard({ item, compact, saved, onSave, onAction }) {
  const action = item.category ? 'Check dates' : 'Add to bag';
  return (
    <article className={compact ? 'listing-card compact-card' : 'listing-card'}>
      <div className="listing-image">
        <img src={item.image} alt={item.imageAlt || item.name} loading="lazy" decoding="async" />
        {onSave && (
          <button
            className="icon-button save-button"
            type="button"
            aria-label={'Save ' + item.name}
            aria-pressed={saved}
            onClick={onSave}
          >
            <Icon name="heart" />
          </button>
        )}
      </div>
      <div className="listing-content">
        {item.isSample && <span className="sample-label">Sample venue</span>}
        <h3>{item.name}</h3>
        <p>{item.location}</p>
        {!compact && item.features?.length > 0 && (
          <ul className="listing-features">{item.features.slice(0, 2).map(feature => <li key={feature}>{feature}</li>)}</ul>
        )}
        <div className="listing-bottom">
          <Price item={item} />
          <button className="button small-button" onClick={onAction} aria-label={action + ' for ' + item.name}>{action}</button>
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [category, setCategory] = useState('hospitality');
  const [kind, setKind] = useState('all');
  const [venues, setVenues] = useState(() => seed.map(presentVenue));
  const [query, setQuery] = useState('');
  const [bag, setBag] = useState(() => Number(localStorage.getItem('narendra-palace-bag') || 0));
  const [saved, setSaved] = useState(() => new Set());
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const toastTimer = useRef();

  useEffect(() => {
    let active = true;
    getVenues()
      .then(results => { if (active) setVenues(results.map(presentVenue)); })
      .catch(() => { /* Keep the sample catalog visible if the API is unavailable. */ });
    return () => { active = false; clearTimeout(toastTimer.current); };
  }, []);

  const hospitality = category === 'hospitality';
  const campaign = campaigns[category];
  const bagSummary = bag + (bag === 1 ? ' item' : ' items');
  const allItems = hospitality ? venues : productRows[category];
  const normalizedQuery = query.trim().toLowerCase();
  const matches = allItems.filter(item => {
    const text = [item.name, item.location, ...(item.features || [])].join(' ').toLowerCase();
    return (!hospitality || kind === 'all' || item.category === kind) && text.includes(normalizedQuery);
  });

  function notify(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3000);
  }

  function selectCategory(next) {
    setCategory(next);
    setKind('all');
    setQuery('');
    setMenuOpen(false);
  }

  function scrollTo(id) {
    document.getElementById(id)?.scrollIntoView();
  }

  function browseKind(next) {
    selectCategory('hospitality');
    setKind(next);
    scrollTo('collection');
  }

  function browseCategory(next) {
    selectCategory(next);
    scrollTo('collection');
  }

  function activateListing(item) {
    if (item.category) {
      setDialog({ venue: item });
      return;
    }
    const nextCount = bag + 1;
    setBag(nextCount);
    localStorage.setItem('narendra-palace-bag', String(nextCount));
    notify(item.name + ' added to your bag');
  }

  function toggleSaved(key) {
    setSaved(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <>
      <aside className="site-context">
        <div className="page-width context-content">
          <span><Icon name="pin" /> Bageshwar, Uttarakhand</span>
          <a href="#local-guide">Local guide <Icon name="arrow" /></a>
        </div>
      </aside>
      <header className="site-header" id="top">
        <div className="page-width header-content">
          <button className="icon-button menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="shop-nav" aria-label={menuOpen ? 'Close categories' : 'Open categories'} onClick={() => setMenuOpen(open => !open)}>
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
          <a className="wordmark" href="#top" onClick={() => selectCategory('hospitality')}>Narendra Palace</a>
          <form className="search-form" role="search" onSubmit={event => { event.preventDefault(); scrollTo('collection'); }}>
            <Icon name="search" />
            <input type="search" aria-label={'Search ' + categories[category].toLowerCase()} placeholder={'Search ' + (hospitality ? 'venues' : category)} value={query} onChange={event => setQuery(event.target.value)} />
            <button type="submit" className="search-submit">Search</button>
          </form>
          <div className="header-tools">
            <button className="button booking-link" type="button" onClick={() => setDialog({})}>Manage booking</button>
            <a className="button admin-link" href="/admin" aria-label="Admin sign in"><span>Admin<span className="admin-link-extra"> sign in</span></span></a>
            <button className="icon-button bag-button" type="button" aria-label={'Shopping bag, ' + bagSummary} onClick={() => notify(bag ? bagSummary + ' in your bag' : 'Your bag is empty')}>
              <Icon name="bag" /><span aria-hidden="true">{bag}</span>
            </button>
          </div>
        </div>
        <nav className={menuOpen ? 'shop-nav menu-open' : 'shop-nav'} id="shop-nav" aria-label="Shop categories">
          <div className="page-width nav-content">
            {Object.entries(categories).map(([key, label]) => (
              <button type="button" key={key} aria-pressed={category === key} onClick={() => selectCategory(key)}>{label}</button>
            ))}
            {hospitality && (
              <div className="nav-subcategories">
                {Object.entries(venueKinds).map(([key, label]) => (
                  <button type="button" key={key} onClick={() => browseKind(key)}>{label}</button>
                ))}
              </div>
            )}
          </div>
        </nav>
      </header>

      <main>
        <section className="campaign" aria-labelledby="campaign-title">
          <div className="page-width campaign-inner">
            <div className="campaign-copy">
              <h1 id="campaign-title">{heroCopy[category][0]}</h1>
              <p>{heroCopy[category][1]}</p>
              <div className="campaign-actions">
                <a className="button primary-button" href="#categories">{hospitality ? 'Explore venues' : 'Browse ' + category}<Icon name="arrow" /></a>
                {hospitality && <a className="button text-button" href="#local-guide">Explore the area</a>}
              </div>
            </div>
            <img className="campaign-image" src={campaign.src} alt={campaign.alt} />
          </div>
        </section>

        <div className="booking-shortcuts page-width" aria-label="Booking shortcuts">
          {bookingOptions.map(option => (
            <button type="button" key={option.kind} onClick={() => browseKind(option.kind)}>
              <Icon name={option.icon} /><span><strong>{option.label}</strong><small>{option.detail}</small></span>
            </button>
          ))}
        </div>

        <section className="page-width storefront-section" id="categories" aria-labelledby="categories-title">
          <div className="section-heading">
            <h2 id="categories-title">Shop by category</h2>
            <button className="text-link" type="button" onClick={() => browseCategory(category)}>View catalog <Icon name="arrow" /></button>
          </div>
          <div className="category-grid">
            {categoryTiles[category].map(([label, image, venueKind]) => (
              <button className="category-tile" type="button" key={label} onClick={() => venueKind ? browseKind(venueKind) : scrollTo('new-arrivals')}>
                <img src={image} alt="" loading="lazy" decoding="async" /><span>{label}<Icon name="arrow" /></span>
              </button>
            ))}
          </div>
        </section>

        <section className="page-width storefront-section local-guide" id="local-guide" aria-labelledby="local-guide-title">
          <div className="section-heading">
            <h2 id="local-guide-title"><Icon name="confluence" /> Around Bageshwar</h2>
            <a className="text-link" href="https://bageshwar.nic.in/tourist-places/">District tourism guide <Icon name="external" /></a>
          </div>
          <div className="place-grid">
            {localPlaces.map(place => (
              <a className="place-link" href={place.url} key={place.name}>
                <strong>{place.name}<Icon name="external" /></strong>
                <span>{place.summary}</span>
              </a>
            ))}
          </div>
        </section>

        <section className="feature-shelf" id="new-arrivals" aria-labelledby="featured-title">
          <div className="page-width">
            <div className="section-heading">
              <h2 id="featured-title">Featured listings</h2>
              <a className="text-link" href="#collection">View catalog <Icon name="arrow" /></a>
            </div>
            <div className="filter-row" aria-label="Featured categories">
              {Object.entries(categories).map(([key, label]) => (
                <button className="button small-button" type="button" aria-pressed={category === key} key={key} onClick={() => selectCategory(key)}>{label}</button>
              ))}
            </div>
            <div className="featured-grid">
              {matches.slice(0, 5).map(item => <ListingCard compact key={item.id ?? item.name} item={item} onAction={() => activateListing(item)} />)}
            </div>
            {!matches.length && <p className="empty-state">No featured listings match your search</p>}
          </div>
        </section>

        <section className="page-width storefront-section planning-section" aria-labelledby="planning-title">
          <div className="section-heading"><h2 id="planning-title">Plan your visit</h2></div>
          <div className="planning-grid">
            <a href="#local-guide"><strong>Explore the area</strong><span>See places to visit around Bageshwar</span><Icon name="arrow" /></a>
            <button type="button" onClick={() => browseKind('all')}><strong>Browse venues</strong><span>Compare rooms, tables and halls</span><Icon name="arrow" /></button>
            <button type="button" onClick={() => setDialog({})}><strong>Find a booking</strong><span>Look it up with your confirmation code</span><Icon name="arrow" /></button>
          </div>
        </section>

        <section className="page-width storefront-section" aria-labelledby="rooms-title">
          <div className="section-heading">
            <h2 id="rooms-title">Shop by room</h2>
            <button className="text-link" type="button" onClick={() => browseCategory('furniture')}>View furniture <Icon name="arrow" /></button>
          </div>
          <div className="category-grid">
            {roomTiles.map(([name, image]) => (
              <button className="category-tile" type="button" key={name} onClick={() => browseCategory('furniture')}>
                <img src={image} alt="" loading="lazy" decoding="async" /><span>{name}<Icon name="arrow" /></span>
              </button>
            ))}
          </div>
        </section>

        <section className="page-width furniture-feature" aria-labelledby="furniture-title">
          <div>
            <h2 id="furniture-title">Living room furniture</h2>
            <p>Explore sofas, chairs and side tables.</p>
            <button className="button" type="button" onClick={() => browseCategory('furniture')}>Browse furniture <Icon name="arrow" /></button>
          </div>
          <img src={productRows.furniture[1].image} alt="A sofa in a living room" loading="lazy" decoding="async" />
        </section>

        <section className="page-width storefront-section" id="collection" aria-labelledby="catalog-title">
          <div className="section-heading">
            <h2 id="catalog-title">{hospitality ? 'Venues in the Bageshwar area' : categories[category]}</h2>
            {(normalizedQuery || kind !== 'all') && <button className="text-link" type="button" onClick={() => selectCategory(category)}>Clear filters</button>}
          </div>
          {hospitality && (
            <div className="filter-row" aria-label="Filter venues">
              {Object.entries({ all: 'All venues', ...venueKinds }).map(([key, label]) => (
                <button className="button small-button" type="button" aria-pressed={kind === key} key={key} onClick={() => setKind(key)}>{label}</button>
              ))}
            </div>
          )}
          <div className="product-grid">
            {matches.map(item => {
              const key = item.id ?? item.name;
              return <ListingCard key={key} item={item} saved={saved.has(key)} onSave={() => toggleSaved(key)} onAction={() => activateListing(item)} />;
            })}
          </div>
          {!matches.length && <p className="empty-state">No listings match these filters</p>}
        </section>

        <section className="service-band" id="booking-information" aria-labelledby="booking-information-title">
          <div className="page-width">
            <h2 id="booking-information-title">Before you book</h2>
            <dl className="booking-facts">
              <div><dt>Banquets</dt><dd>Choose a full day or one session</dd></div>
              <div><dt>Hotels</dt><dd>Rooms are reserved for each night of your stay</dd></div>
              <div><dt>Restaurants</dt><dd>Availability depends on the time and party size</dd></div>
              <div><dt>Changes and cancellations</dt><dd>Find your reservation with its confirmation code</dd></div>
            </dl>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="page-width footer-grid">
          <div><a className="wordmark" href="#top">Narendra Palace</a><p>Bageshwar, Uttarakhand</p></div>
          <div><h2>Shop</h2>{Object.entries(categories).map(([key, label]) => <button type="button" key={key} onClick={() => browseCategory(key)}>{label}</button>)}</div>
          <div><h2>Book a venue</h2>{Object.entries(venueKinds).map(([key, label]) => <button type="button" key={key} onClick={() => browseKind(key)}>{label}</button>)}</div>
          <div><h2>Visit Bageshwar</h2><a href="#local-guide">Local guide</a><a href="#booking-information">Booking information</a><button type="button" onClick={() => setDialog({})}>Manage booking</button><a href="/admin">Admin sign in</a></div>
        </div>
        <div className="page-width footer-bottom">© 2026 Narendra Palace</div>
      </footer>

      {dialog && <BookingDialog venue={dialog.venue} onClose={() => setDialog(null)} />}
      <div className="toast-region" role="status">{toast && <div className="toast">{toast}</div>}</div>
    </>
  );
}
