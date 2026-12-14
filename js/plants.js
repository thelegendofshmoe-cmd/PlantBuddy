// Built-in care list for common houseplants.
// min / max: soil moisture % (from the calibrated sensor) where the plant is happy.
//   Below min the pet looks thirsty, above max it looks soggy.
// target: where "Water now" stops (a bit under max, because the sensor keeps rising as water soaks in).
// feedDays: days between feeds in spring/summer. winterFeed: multiply in Nov-Feb (0 = don't feed in winter).
// rotateDays: turn the pot so it grows evenly. repotMonths: typical time between repots.
// light: 'low' | 'medium' | 'bright' | 'sun'.
export const PLANTS = [
  { key: 'pothos', name: 'Pothos', min: 30, max: 75, target: 62, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Water when the top 2-3 cm of soil is dry. Yellow leaves usually mean too much water.' },
  { key: 'snake', name: 'Snake plant', min: 12, max: 50, target: 40, feedDays: 45, winterFeed: 0, rotateDays: 30, repotMonths: 30, light: 'low', tip: 'Let the soil dry out fully between waterings. It loves being ignored.' },
  { key: 'zz', name: 'ZZ plant', min: 15, max: 55, target: 45, feedDays: 45, winterFeed: 0, rotateDays: 30, repotMonths: 30, light: 'low', tip: 'Thick roots store water, so water only when it is fully dry.' },
  { key: 'monstera', name: 'Monstera', min: 30, max: 75, target: 62, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'bright', tip: 'Bright indirect light. Wipe the big leaves now and then.' },
  { key: 'peacelily', name: 'Peace lily', min: 40, max: 85, target: 72, feedDays: 42, winterFeed: 0, rotateDays: 14, repotMonths: 18, light: 'low', tip: 'Droops dramatically when thirsty and perks up fast after a drink.' },
  { key: 'spider', name: 'Spider plant', min: 30, max: 75, target: 62, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Brown tips often come from tap water. Rain or filtered water helps.' },
  { key: 'philodendron', name: 'Heartleaf philodendron', min: 30, max: 75, target: 62, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Water when the top few cm are dry. Easy and forgiving.' },
  { key: 'fiddle', name: 'Fiddle leaf fig', min: 30, max: 70, target: 58, feedDays: 30, winterFeed: 0, rotateDays: 7, repotMonths: 24, light: 'bright', tip: 'Hates being moved. Turn it a little each week for straight growth.' },
  { key: 'rubber', name: 'Rubber plant', min: 25, max: 70, target: 58, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'bright', tip: 'Let the top half dry between waterings.' },
  { key: 'aloe', name: 'Aloe vera', min: 8, max: 40, target: 32, feedDays: 60, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'sun', tip: 'Soak, then let it dry out completely. Needs lots of light.' },
  { key: 'jade', name: 'Jade plant', min: 10, max: 45, target: 36, feedDays: 60, winterFeed: 0, rotateDays: 14, repotMonths: 30, light: 'sun', tip: 'Wrinkly leaves mean thirsty, soft yellow leaves mean too wet.' },
  { key: 'succulent', name: 'Succulent (echeveria and friends)', min: 8, max: 40, target: 32, feedDays: 60, winterFeed: 0, rotateDays: 7, repotMonths: 24, light: 'sun', tip: 'Water deeply but rarely. Stretching means it wants more sun.' },
  { key: 'cactus', name: 'Cactus', min: 5, max: 35, target: 28, feedDays: 60, winterFeed: 0, rotateDays: 14, repotMonths: 36, light: 'sun', tip: 'Very little water in winter. Sunniest window in the house.' },
  { key: 'christmascactus', name: 'Christmas cactus', min: 30, max: 70, target: 58, feedDays: 30, winterFeed: 0, rotateDays: 0, repotMonths: 30, light: 'medium', tip: 'Do not turn or move it while it has buds, or they can drop.' },
  { key: 'poinsettia', name: 'Poinsettia', min: 35, max: 70, target: 60, feedDays: 30, winterFeed: 0, rotateDays: 7, repotMonths: 12, light: 'bright', tip: 'Keep away from cold drafts. Water when the surface feels dry.' },
  { key: 'calathea', name: 'Calathea / prayer plant', min: 45, max: 85, target: 72, feedDays: 30, winterFeed: 2, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Likes evenly moist soil and humid air. Crispy edges mean dry air.' },
  { key: 'fern', name: 'Boston fern', min: 50, max: 90, target: 78, feedDays: 30, winterFeed: 2, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Never let it dry out. Loves a steamy bathroom.' },
  { key: 'aglaonema', name: 'Chinese evergreen', min: 30, max: 70, target: 58, feedDays: 42, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'low', tip: 'Very tolerant. Keep it away from cold windows.' },
  { key: 'dracaena', name: 'Dracaena', min: 25, max: 65, target: 55, feedDays: 42, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'medium', tip: 'Sensitive to tap water fluoride. Brown tips are normal-ish.' },
  { key: 'palm', name: 'Parlor palm', min: 35, max: 75, target: 62, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'low', tip: 'Keep lightly moist. Happy in low light.' },
  { key: 'pilea', name: 'Pilea (money plant)', min: 30, max: 70, target: 58, feedDays: 30, winterFeed: 0, rotateDays: 7, repotMonths: 12, light: 'bright', tip: 'Turn it every week or it leans hard toward the window.' },
  { key: 'pearls', name: 'String of pearls', min: 12, max: 50, target: 40, feedDays: 45, winterFeed: 0, rotateDays: 14, repotMonths: 24, light: 'bright', tip: 'Water when the pearls feel a little soft. Rot comes from too much water.' },
  { key: 'violet', name: 'African violet', min: 40, max: 75, target: 64, feedDays: 21, winterFeed: 1, rotateDays: 7, repotMonths: 12, light: 'medium', tip: 'Water from below and keep water off the fuzzy leaves.' },
  { key: 'orchid', name: 'Orchid (moth orchid)', min: 25, max: 65, target: 55, feedDays: 14, winterFeed: 2, rotateDays: 0, repotMonths: 18, light: 'medium', tip: 'In bark the sensor reads low, so trust the pet more than the number. Water about weekly.' },
  { key: 'hoya', name: 'Hoya', min: 15, max: 55, target: 45, feedDays: 30, winterFeed: 0, rotateDays: 0, repotMonths: 30, light: 'bright', tip: 'Likes to dry out and be a bit root-bound. Do not move it while it blooms.' },
  { key: 'ivy', name: 'English ivy', min: 35, max: 75, target: 62, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Likes cooler rooms and evenly moist soil.' },
  { key: 'anthurium', name: 'Anthurium', min: 35, max: 75, target: 62, feedDays: 30, winterFeed: 2, rotateDays: 14, repotMonths: 24, light: 'bright', tip: 'Bright indirect light keeps the red flowers coming.' },
  { key: 'basil', name: 'Basil', min: 45, max: 85, target: 72, feedDays: 14, winterFeed: 1, rotateDays: 3, repotMonths: 6, light: 'sun', tip: 'Thirsty and sun hungry. Pinch the tops so it bushes out.' },
  { key: 'mint', name: 'Mint', min: 50, max: 90, target: 78, feedDays: 21, winterFeed: 1, rotateDays: 7, repotMonths: 12, light: 'bright', tip: 'Never let it dry out. Grows fast, so trim often.' },
  { key: 'rosemary', name: 'Rosemary', min: 20, max: 55, target: 45, feedDays: 30, winterFeed: 0, rotateDays: 7, repotMonths: 12, light: 'sun', tip: 'Likes to dry between waterings and wants the sunniest spot.' },
  { key: 'custom', name: 'Something else (set my own)', min: 30, max: 70, target: 58, feedDays: 30, winterFeed: 0, rotateDays: 14, repotMonths: 18, light: 'medium', tip: 'Set the numbers yourself in Plant settings.' },
];

export const LIGHT_WORDS = {
  low: 'Low to medium light, away from direct sun',
  medium: 'Medium, bright indirect light',
  bright: 'Bright indirect light, near a window',
  sun: 'Direct sun for a few hours a day',
};
// Light sensor % that counts as "too dark" during the day, by light need (only used if a light sensor is fitted).
export const LIGHT_MIN = { low: 10, medium: 20, bright: 35, sun: 50 };

export function plantByKey(key) {
  return PLANTS.find(p => p.key === key) || PLANTS[0];
}
