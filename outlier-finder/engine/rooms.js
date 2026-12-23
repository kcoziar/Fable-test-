// Where in the home a product belongs, so people can look around a room and tick what they own.

export const ROOMS = {
  kitchen: 'Kitchen',
  cleaning: 'Cleaning, heat and air',
  bathroom: 'Bathroom and beauty',
  living: 'Bedroom and living room',
  office: 'Office and electronics',
  garage: 'Garage and tools',
  garden: 'Garden and outdoors',
  pets: 'Pets',
  fitness: 'Health and fitness',
  hobbies: 'Kids and hobbies',
  other: 'Everything else',
};

// Tried in order on Amazon's category path.
const RULES = [
  [/^Pet Supplies/, 'pets'],
  [/Vacuums|Heating, Cooling & Air|Irons & Steamers|Janitorial|Household Supplies|Laundry/, 'cleaning'],
  [/Kitchen & Dining|Refrigerators|Ranges|^Appliances|Restaurant/, 'kitchen'],
  [/^Beauty|Oral Care|Bath|Jewelry & Watch/, 'bathroom'],
  [/^Baby|^Toys|^Musical|^Arts|Additive Manufacturing/, 'hobbies'],
  [/^Patio|^Hunting|Outdoor Recreation/, 'garden'],
  [/^Health|Exercise|^Sports|^Mobility|Medical/, 'fitness'],
  [/^Electronics|^Office|^Video Games|^Cell Phones/, 'office'],
  [/Furniture|Bedding|Décor|Storage & |Lighting/, 'living'],
  [/^Tools|^Automotive|^Industrial/, 'garage'],
  [/^Home/, 'living'],
];
const BY_RATE = {
  pets: 'pets', kitchen: 'kitchen', beauty: 'bathroom', luxury_beauty: 'bathroom', lawn_garden: 'garden', furniture: 'living',
  home: 'living', tools: 'garage', automotive: 'garage', home_improvement: 'garage', sports: 'fitness', health: 'fitness',
  outdoors: 'garden', baby: 'hobbies', toys: 'hobbies', musical: 'hobbies', headphones: 'office', pc: 'office', tv: 'office', videogames: 'office',
};

export function roomOf(p) {
  const path = (p.crumbs || []).join(' > ');
  return RULES.find(([re]) => re.test(path))?.[1] || BY_RATE[p.rateKey] || 'other';
}
