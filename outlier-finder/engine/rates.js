// What Amazon pays per sale.
// ONSITE: Amazon's "Onsite Associates Program Commission Income Statement", Table A
// (videos shown on Amazon itself). OFFSITE: the standard Associates table (links you share).
// Both read from Associates Central in December 2026. Amazon can change them at any time.

export const RATES = {
  luxury_beauty: { label: 'Luxury Beauty', onsite: 0.04, offsite: 0.10 },
  furniture: { label: 'Furniture', onsite: 0.03, offsite: 0.03 },
  home: { label: 'Home', onsite: 0.03, offsite: 0.03 },
  home_improvement: { label: 'Home Improvement', onsite: 0.03, offsite: 0.03 },
  lawn_garden: { label: 'Lawn & Garden', onsite: 0.03, offsite: 0.03 },
  pets: { label: 'Pets', onsite: 0.03, offsite: 0.03 },
  beauty: { label: 'Beauty', onsite: 0.02, offsite: 0.03 },
  musical: { label: 'Musical Instruments', onsite: 0.02, offsite: 0.03 },
  business: { label: 'Business & Industrial', onsite: 0.02, offsite: 0.03 },
  tools: { label: 'Tools', onsite: 0.0175, offsite: 0.03 },
  handmade: { label: 'Handmade', onsite: 0.0125, offsite: 0.05 },
  kitchen: { label: 'Kitchen', onsite: 0.0125, offsite: 0.045 },
  automotive: { label: 'Automotive', onsite: 0.0125, offsite: 0.045 },
  sports: { label: 'Sports', onsite: 0.0125, offsite: 0.03 },
  health: { label: 'Health & Personal Care', onsite: 0.0125, offsite: 0.01 },
  headphones: { label: 'Headphones', onsite: 0.01, offsite: 0.03 },
  apparel: { label: 'Apparel, Shoes, Watches & Jewelry', onsite: 0.01, offsite: 0.04 },
  luggage: { label: 'Luggage', onsite: 0.01, offsite: 0.04 },
  amazon_devices: { label: 'Echo & Ring Devices', onsite: 0.01, offsite: 0.04 },
  outdoors: { label: 'Outdoors', onsite: 0.0075, offsite: 0.03 },
  baby: { label: 'Baby', onsite: 0.005, offsite: 0.03 },
  toys: { label: 'Toys', onsite: 0.005, offsite: 0.03 },
  books: { label: 'Physical Books', onsite: 0.005, offsite: 0.045 },
  grocery: { label: 'Grocery', onsite: 0.005, offsite: 0.01 },
  pc: { label: 'PC & Components', onsite: 0.005, offsite: 0.025 },
  tv: { label: 'Televisions', onsite: 0.005, offsite: 0.02 },
  videogames: { label: 'Video Games & Consoles', onsite: 0.005, offsite: 0.01 },
  other: { label: 'All other categories', onsite: 0.01, offsite: 0.04 },
};

// Amazon files every item under an internal product group ("gl_furniture", "gl_kitchen"),
// which its pages expose and whose names line up with the commission categories above.
// Two near-identical products can sit in different groups and pay 3% versus 1.25%.
// This link is our reading, not something Amazon states: check it against real earnings.
const PRODUCT_GROUPS = {
  furniture: 'furniture', home: 'home', home_improvement: 'home_improvement',
  lawn_and_garden: 'lawn_garden', pet_products: 'pets', kitchen: 'kitchen',
  automotive: 'automotive', sports: 'sports', outdoors: 'outdoors', tools: 'tools',
  beauty: 'beauty', luxury_beauty: 'luxury_beauty', premium_beauty: 'luxury_beauty',
  drugstore: 'health', health_and_beauty: 'health', personal_care_appliances: 'health', health_personal_care: 'health',
  musical_instruments: 'musical', biss: 'business', business_industrial_supplies: 'business', biss_basic: 'business',
  baby_product: 'baby', toy: 'toys', toys: 'toys', book: 'books', grocery: 'grocery',
  pc: 'pc', personal_computer: 'pc', video_games: 'videogames', television: 'tv', tv: 'tv',
  apparel: 'apparel', shoes: 'apparel', watch: 'apparel', jewelry: 'apparel', luggage: 'luggage',
  amazon_devices: 'amazon_devices', amazon_home: 'amazon_devices',
  office_product: 'other', wireless: 'other', ce: 'other', electronics: 'other', camera: 'other', major_appliances: 'other',
  home_entertainment: 'other', lighting: 'home_improvement', prestige_beauty: 'luxury_beauty',
  art_craft_supplies: 'other', arts_and_crafts: 'other', art_and_craft_supply: 'other', gps: 'other', home_theater: 'other',
};

// Breadcrumb rules, used when a page does not expose its product group. First match wins.
const CRUMB_RULES = [
  [/^Pet Supplies/, 'pets'],
  [/^Patio, Lawn & Garden/, 'lawn_garden'],
  [/^Home & Kitchen > Furniture/, 'furniture'],
  [/^Home & Kitchen > Kitchen/, 'kitchen'],
  [/^Home & Kitchen/, 'home'],
  [/^Tools & Home Improvement > (Power|Hand) .*Tools|^Tools & Home Improvement > Power & Hand Tools/, 'tools'],
  [/^Tools & Home Improvement/, 'home_improvement'],
  [/^Automotive/, 'automotive'],
  [/^Sports & Outdoors > Outdoor Recreation/, 'outdoors'],
  [/^Sports & Outdoors/, 'sports'],
  [/^Beauty & Personal Care/, 'beauty'],
  [/^Health & Household/, 'health'],
  [/^Baby/, 'baby'],
  [/^Toys & Games/, 'toys'],
  [/^Musical Instruments/, 'musical'],
  [/^Industrial & Scientific/, 'business'],
  [/^Electronics > Headphones/, 'headphones'],
  [/^Electronics > Computers|^Computers/, 'pc'],
  [/^Electronics > Television & Video > Televisions/, 'tv'],
  [/^Video Games/, 'videogames'],
  [/Luggage/, 'luggage'],
  [/^Clothing, Shoes & Jewelry/, 'apparel'],
  [/^Books/, 'books'],
  [/^Grocery/, 'grocery'],
];

// Best evidence first: product group, then breadcrumbs, then the looser display group.
export function rateKey({ productGroup, crumbs, displayGroup, fallback } = {}) {
  const path = (crumbs || []).join(' > ');
  if (productGroup && PRODUCT_GROUPS[productGroup]) {
    const key = PRODUCT_GROUPS[productGroup];
    // Headphones and televisions have their own rate but share a group with other electronics.
    if (key === 'other' && /Headphones/.test(path)) return 'headphones';
    if (key === 'other' && /> Televisions/.test(path)) return 'tv';
    return key;
  }
  for (const [re, key] of CRUMB_RULES) if (path && re.test(path)) return key;
  if (displayGroup && PRODUCT_GROUPS[displayGroup]) return PRODUCT_GROUPS[displayGroup];
  return fallback && RATES[fallback] ? fallback : 'other';
}

export const isKnownGroup = (group) => Boolean(group && PRODUCT_GROUPS[group]);
