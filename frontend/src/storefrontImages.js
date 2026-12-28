import banquetCelebration from './assets/hospitality/banquet-celebration.webp';
import banquetReception from './assets/hospitality/banquet-reception.webp';
import bedroomInspiration from './assets/hospitality/bedroom-inspiration.webp';
import cafeVeranda from './assets/hospitality/cafe-veranda.webp';
import compactRoom from './assets/hospitality/compact-room-inspiration.webp';
import diningInspiration from './assets/hospitality/dining-inspiration.webp';
import hotelGarden from './assets/hospitality/hotel-garden.avif';
import hotelKingRoom from './assets/hospitality/hotel-king-room.webp';
import hotelSuite from './assets/hospitality/hotel-suite-hero.webp';
import hotelWindowRoom from './assets/hospitality/hotel-window-room.webp';
import restaurantDining from './assets/hospitality/restaurant-dining.webp';
import restaurantNoodles from './assets/hospitality/restaurant-noodles.webp';
import restaurantTerrace from './assets/hospitality/restaurant-terrace.webp';

export const hospitalityHero = {
  src: hotelSuite,
  alt: 'A hotel suite with a tufted headboard and a seating area by the windows',
};

export const hospitalityTiles = [
  ['Banquet halls', banquetCelebration, 'banquet'],
  ['Hotels & rooms', hotelKingRoom, 'hotel'],
  ['Restaurants', restaurantNoodles, 'restaurant'],
  ['Garden stays', hotelGarden, 'hotel'],
  ['City escapes', hotelWindowRoom, 'hotel'],
  ['Gather together', banquetReception, 'banquet'],
];

export const roomPhotos = {
  bedroom: bedroomInspiration,
  dining: diningInspiration,
  outdoor: hotelGarden,
  compact: compactRoom,
};

// Illustrative photos for the sample catalog. Live venues can supply their own images.
export const venuePhotos = new Map([
  ['the-glasshouse', { image: banquetCelebration, imageAlt: 'Banquet room decorated with red and white balloons' }],
  ['copper-room', { image: banquetReception, imageAlt: 'Indoor reception room set up for a celebration' }],
  ['the-terrace-house', { image: hotelKingRoom, imageAlt: 'Hotel guest room with a gold tufted headboard' }],
  ['palm-and-pine', { image: hotelGarden, imageAlt: 'A garden path and pond in front of a tree-lined property' }],
  ['atelier-stay', { image: hotelWindowRoom, imageAlt: 'Hotel guest room beside a balcony door' }],
  ['olive-and-oak', { image: restaurantTerrace, imageAlt: 'A covered restaurant terrace with glass tables' }],
  ['little-ginger', { image: restaurantDining, imageAlt: 'Indoor restaurant with rows of set tables' }],
  ['blue-door-cafe', { image: cafeVeranda, imageAlt: 'A café veranda with red chairs and plants' }],
]);
