/**
 * Everything a person adapting this template is likely to change lives here:
 * limits, currencies, colors, fonts, categories, kinds of service, name rules,
 * and the sample album. After changing `theme`, run `pnpm run theme`.
 *
 * Amounts are whole numbers in the smallest unit of the currency: 1799 is $17.99.
 */

// ---------------------------------------------------------------- Limits

export const limits = {
  accounts: 10,
  transactions: 20_000,
  fileBytes: 5 * 1024 * 1024,
  /** Rows in 1 request to the server. */
  batchRows: 1_000,
  batchBytes: 1_500_000,
  /** Tries allowed per window, counted in the database under a hashed key. */
  rates: {
    signUp: { tries: 5, seconds: 3600 },
    signIn: { tries: 10, seconds: 900 },
    code: { tries: 5, seconds: 3600 },
    check: { tries: 10, seconds: 900 },
    import: { tries: 40, seconds: 3600 },
    push: { tries: 400, seconds: 600 },
    pull: { tries: 600, seconds: 600 }
  }
} as const;

// ------------------------------------------------------------ Currencies

export const currencies = {
  USD: { name: 'US dollar', symbol: '$', digits: 2 },
  EUR: { name: 'Euro', symbol: '€', digits: 2 },
  GBP: { name: 'British pound', symbol: '£', digits: 2 },
  JPY: { name: 'Japanese yen', symbol: '¥', digits: 0 },
  CAD: { name: 'Canadian dollar', symbol: 'CA$', digits: 2 },
  AUD: { name: 'Australian dollar', symbol: 'A$', digits: 2 },
  NZD: { name: 'New Zealand dollar', symbol: 'NZ$', digits: 2 },
  CHF: { name: 'Swiss franc', symbol: 'CHF ', digits: 2 },
  SEK: { name: 'Swedish krona', symbol: 'SEK ', digits: 2 },
  INR: { name: 'Indian rupee', symbol: '₹', digits: 2 },
  MXN: { name: 'Mexican peso', symbol: 'MX$', digits: 2 },
  BRL: { name: 'Brazilian real', symbol: 'R$', digits: 2 }
} as const satisfies Record<
  string,
  { name: string; symbol: string; digits: number }
>;

export type Currency = keyof typeof currencies;

// ----------------------------------------------------------------- Theme

export const theme = {
  fonts: {
    /** Amounts and headings. */
    display: "'Chonburi', 'Rozha One', 'Bodoni MT', Georgia, serif",
    /** Small engraved legends on stamps and the wordmark. */
    legend: "'Diplomata SC', 'Chonburi', Georgia, serif",
    /** The interface. */
    body: "'Libre Franklin Variable', 'Franklin Gothic Medium', Arial, sans-serif"
  },
  /** Printing inks on the stamps. Ink doesn't change when the light does. */
  inks: { blue: '#1c3f7c', vermilion: '#b5341c', night: '#232a3d' },
  /** Album paper in daylight. */
  light: {
    desk: '#aeb7a6',
    paper: '#d5dbcd',
    paperDeep: '#c6cebd',
    stamp: '#f6f1e2',
    ink: '#16294f',
    inkSoft: '#43516b',
    rule: '#8c9a90',
    blue: '#1c3f7c',
    vermilion: '#b8321a',
    vermilionInk: '#a32a14',
    onInk: '#f6f1e2',
    good: '#1f5540'
  },
  /** The same album at night, under a desk lamp. */
  dark: {
    desk: '#0f1512',
    paper: '#27302a',
    paperDeep: '#1e2621',
    stamp: '#e9dfc4',
    ink: '#ece5cf',
    inkSoft: '#b3b9a6',
    rule: '#5a685e',
    blue: '#9db9ea',
    vermilion: '#ef7a5c',
    vermilionInk: '#f38f74',
    onInk: '#141c2c',
    good: '#97cbaa'
  }
} as const;

// ------------------------------------------------------------ Categories

/** `bill` categories hold household bills, so they never become stamps. */
export const categories = [
  { id: 'home', name: 'Rent and home', kind: 'bill' },
  { id: 'utilities', name: 'Utilities', kind: 'bill' },
  { id: 'insurance', name: 'Insurance', kind: 'bill' },
  { id: 'groceries', name: 'Groceries', kind: 'spend' },
  { id: 'dining', name: 'Dining out', kind: 'spend' },
  { id: 'coffee', name: 'Coffee', kind: 'spend' },
  { id: 'transport', name: 'Car and transport', kind: 'spend' },
  { id: 'health', name: 'Health and fitness', kind: 'spend' },
  { id: 'household', name: 'Household', kind: 'spend' },
  { id: 'clothing', name: 'Clothing', kind: 'spend' },
  { id: 'travel', name: 'Travel', kind: 'spend' },
  { id: 'screen', name: 'Watch and listen', kind: 'spend' },
  { id: 'reading', name: 'Reading and learning', kind: 'spend' },
  { id: 'software', name: 'Software and cloud', kind: 'spend' },
  { id: 'pets', name: 'Pets', kind: 'spend' },
  { id: 'fun', name: 'Fun and games', kind: 'spend' },
  { id: 'other', name: 'Everything else', kind: 'spend' },
  { id: 'pay', name: 'Pay', kind: 'income' },
  { id: 'transfer', name: 'Transfers', kind: 'transfer' }
] as const;

export type CategoryId = (typeof categories)[number]['id'];

/** Words in a bank description that suggest a category. First match wins. */
export const categoryHints: [CategoryId, string][] = [
  ['transfer', 'transfer|card payment|payment thank you|autopay pmt|epayment'],
  ['pay', 'payroll|salary|direct dep|dir dep|wages'],
  ['home', 'rent|mortgage|hoa dues|property|apartments'],
  ['insurance', 'insurance|assurance|mutual auto'],
  [
    'utilities',
    'electric|power co|energy|water dept|sewer|gas co|natural gas|internet|broadband|fiber|wireless|mobile|telecom'
  ],
  ['groceries', 'market|grocer|supermarket|foods|co-op|farm|provisions'],
  ['coffee', 'coffee|espresso|cafe|roaster|blue heron'],
  [
    'dining',
    'restaurant|taqueria|pizza|kitchen|grill|diner|noodle|bistro|tavern|bakery|deli|brewing|ramen'
  ],
  ['transport', 'fuel|gas station|parking|auto|garage|transit|taxi|toll|tire'],
  ['travel', 'airlines|airways|hotel|inn |lodge|hostel|ferry|rail pass'],
  [
    'health',
    'pharmacy|dental|clinic|drug|optical|gym|climbing|yoga|salon|meditation'
  ],
  ['screen', 'video|stream|music|audio|radio|podcast|tv'],
  ['reading', 'news|daily|books|magazine|press|language|course|library'],
  ['software', 'cloud|software|vpn|password|hosting|app |domain'],
  ['pets', 'pet|vet |veterinary|kennel'],
  ['fun', 'cinema|theater|games|tickets|museum|bowling|records'],
  ['clothing', 'apparel|clothing|shoes|outfitters|thread'],
  ['household', 'hardware|garden|home goods|general store|razor']
];

// ------------------------------------------------------ Kinds of service

export type PictureId =
  | 'tv' | 'gramophone' | 'radio' | 'headphones' | 'newspaper' | 'books'
  | 'cloud' | 'key' | 'lighthouse' | 'kettlebell' | 'mountain' | 'lotus'
  | 'moon' | 'shoe' | 'carrot' | 'coffeepot' | 'teapot' | 'bottle' | 'pot'
  | 'bread' | 'cat' | 'razor' | 'mortar' | 'tulip' | 'globe' | 'owl'
  | 'compass' | 'typewriter' | 'quill' | 'antenna' | 'envelope' | 'camera'
  | 'knight' | 'umbrella' | 'car' | 'bicycle' | 'train' | 'telephone'
  | 'padlock' | 'fern';

export type SubInterval = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

type Kind = {
  id: string;
  name: string;
  picture: PictureId;
  interval: SubInterval;
  category: CategoryId;
  /** Words that suggest this kind when a payment is found in a bank file. */
  words: string;
};

const kind = (
  id: string,
  name: string,
  picture: PictureId,
  interval: SubInterval,
  category: CategoryId,
  words: string
): Kind => ({ id, name, picture, interval, category, words });

/** 40 common kinds of service, all generic. */
export const kinds: Kind[] = [
  kind('video', 'Video streaming', 'tv', 'monthly', 'screen', 'video|stream|films|tv|lantern'),
  kind('music', 'Music', 'gramophone', 'monthly', 'screen', 'music|audio|songs'),
  kind('podcasts', 'Podcasts and radio', 'radio', 'monthly', 'screen', 'podcast|radio'),
  kind('audiobooks', 'Audiobooks', 'headphones', 'monthly', 'reading', 'audiobook|listening|quill'),
  kind('newspaper', 'Newspaper', 'newspaper', 'weekly', 'reading', 'news|daily|times|gazette|herald'),
  kind('ebooks', 'E-books', 'books', 'monthly', 'reading', 'books|library|reader'),
  kind('cloud', 'Cloud storage', 'cloud', 'monthly', 'software', 'cloud|locker|storage|backup|drive'),
  kind('passwords', 'Password manager', 'key', 'yearly', 'software', 'password|vault'),
  kind('vpn', 'Private network', 'lighthouse', 'monthly', 'software', 'vpn|private net'),
  kind('gym', 'Gym', 'kettlebell', 'monthly', 'health', 'gym|fitness|strength'),
  kind('climbing', 'Climbing or outdoor club', 'mountain', 'monthly', 'health', 'climb|summit|ridge|trail'),
  kind('yoga', 'Yoga classes', 'lotus', 'monthly', 'health', 'yoga|pilates|stretch'),
  kind('meditation', 'Meditation', 'moon', 'monthly', 'health', 'meditat|calm|sleep|stillpond'),
  kind('running', 'Running app', 'shoe', 'monthly', 'health', 'running|runner|stride'),
  kind('produce', 'Vegetable box', 'carrot', 'weekly', 'groceries', 'farm|veg|produce|harvest'),
  kind('coffee', 'Coffee club', 'coffeepot', 'monthly', 'coffee', 'coffee|roast|beans'),
  kind('tea', 'Tea club', 'teapot', 'monthly', 'coffee', 'tea '),
  kind('wine', 'Wine club', 'bottle', 'quarterly', 'dining', 'wine|vineyard|cellar'),
  kind('meals', 'Meal kit', 'pot', 'weekly', 'groceries', 'meal|supper|kitchen kit'),
  kind('bakery', 'Bread subscription', 'bread', 'weekly', 'groceries', 'bread|bakery|loaf'),
  kind('pets', 'Pet food', 'cat', 'monthly', 'pets', 'pet|bones|paws|kibble'),
  kind('razor', 'Razors and grooming', 'razor', 'quarterly', 'household', 'razor|shave|groom'),
  kind('vitamins', 'Vitamins and refills', 'mortar', 'monthly', 'health', 'vitamin|supplement|refill'),
  kind('flowers', 'Flowers', 'tulip', 'monthly', 'household', 'flower|floral|bloom'),
  kind('language', 'Language lessons', 'globe', 'monthly', 'reading', 'language|atlas|lingua'),
  kind('courses', 'Online courses', 'owl', 'monthly', 'reading', 'course|academy|school|lesson'),
  kind('design', 'Design software', 'compass', 'monthly', 'software', 'design|draft|motionboard|studio'),
  kind('office', 'Office software', 'typewriter', 'yearly', 'software', 'office|docs|software'),
  kind('notes', 'Notes and writing', 'quill', 'yearly', 'software', 'notes|writing|journal'),
  kind('website', 'Website or domain', 'antenna', 'yearly', 'software', 'hosting|domain|website'),
  kind('email', 'Email or newsletter', 'envelope', 'monthly', 'software', 'mail|newsletter|letter'),
  kind('photos', 'Photo storage', 'camera', 'monthly', 'software', 'photo|picture|prints'),
  kind('games', 'Games', 'knight', 'monthly', 'fun', 'game|arcade|play'),
  kind('weather', 'Weather app', 'umbrella', 'yearly', 'software', 'weather|forecast'),
  kind('carwash', 'Car wash', 'car', 'monthly', 'transport', 'car wash|wash club'),
  kind('bikes', 'Bike share', 'bicycle', 'yearly', 'transport', 'bike|cycle'),
  kind('transit', 'Transit pass', 'train', 'monthly', 'transport', 'transit pass|rail pass|metro'),
  kind('calls', 'Calling or fax', 'telephone', 'monthly', 'utilities', 'calling|voicemail|fax'),
  kind('unit', 'Storage unit', 'padlock', 'monthly', 'household', 'self storage|unit rental|locker rental'),
  kind('nature', 'Garden or nature guide', 'fern', 'monthly', 'reading', 'fern|garden guide|field guide|botan')
];

// ------------------------------------------------------------ Name rules

/**
 * How a bank's text becomes a readable name. `prefix` rules strip the words
 * card networks put in front. The person can switch each one off in Settings.
 */
export const defaultRules: { match: string; about: string }[] = [
  { match: 'SQ *', about: 'Added by a card reader' },
  { match: 'TST* ', about: 'Added by a restaurant till' },
  { match: 'SP * ', about: 'Added by a web shop' },
  { match: 'PY *', about: 'Added by a payment service' },
  { match: 'POS DEBIT ', about: 'Added by the bank' },
  { match: 'ACH DEBIT ', about: 'Added by the bank' },
  { match: 'RECURRING ', about: 'Added by the bank' }
];

// ----------------------------------------------------------- Sample album

export type SampleSub = {
  name: string;
  /** The text the bank prints. */
  raw: string;
  kind: string;
  price: number;
  interval: SubInterval;
  on: 'card' | 'checking';
  /** Day of the month for monthly, quarterly, and yearly payments. */
  day: number;
  /** 0 is Sunday. Only for weekly payments. */
  weekday?: number;
  /** An earlier price, and how many months ago it changed. */
  was?: { price: number; monthsAgo: number };
  /** Days until a free trial ends. */
  trialEndsIn?: number;
  /** How many months ago the last payment was, for yearly ones. */
  lastPaidMonthsAgo?: number;
  /** Days since it was last used. Leave out if it was never marked. */
  usedDaysAgo?: number;
  cancelUrl?: string;
  note?: string;
};

export type SampleShop = {
  name: string;
  raw: string;
  category: CategoryId;
  on: 'card' | 'checking';
  /** Visits in an average month. */
  perMonth: number;
  /** Lowest and highest amount. */
  range?: [number, number];
  /** Fixed prices to pick from instead of a range. */
  prices?: number[];
  /** Always on this weekday. 0 is Sunday. */
  weekday?: number;
};

export const sample = {
  seed: 1911,
  months: 14,
  person: {
    name: 'Noor Whitfield',
    work: 'Physical therapist',
    city: 'Asheville, North Carolina'
  },
  currency: 'USD' as Currency,
  keep: 25_000,
  /** The opening balance is worked out so that this much is safe to spend. */
  checking: { name: 'Laurel Bank Checking', safeToday: 82_460 },
  card: { name: 'Laurel Bank Card', opening: -41_260, payDay: 21 },
  pay: { name: 'Pisgah Physical Therapy', raw: 'PISGAH PHYSICAL THERAPY PAYROLL', amount: 214_038 },
  savings: { name: 'Transfer to savings', raw: 'TRANSFER TO SAVINGS 4471', amount: 60_000 },

  subscriptions: [
    { name: 'Tumbling Creek Farm Box', raw: 'TUMBLING CREEK FARM BOX', kind: 'produce', price: 2_800, interval: 'weekly', on: 'card', day: 1, weekday: 2, usedDaysAgo: 3, note: 'Small box. Skip weeks by Sunday noon.' },
    { name: 'Ridgeline Climbing', raw: 'RIDGELINE CLIMBING LLC', kind: 'climbing', price: 6_400, interval: 'monthly', on: 'card', day: 3, usedDaysAgo: 5 },
    { name: 'Good Bones Pet Food', raw: 'SP * GOOD BONES PET FOOD', kind: 'pets', price: 4_150, interval: 'monthly', on: 'card', day: 12, usedDaysAgo: 1 },
    { name: 'Motionboard', raw: 'MOTIONBOARD SOFTWARE', kind: 'design', price: 2_900, interval: 'monthly', on: 'card', day: 8, was: { price: 2_400, monthsAgo: 2 }, usedDaysAgo: 2, note: 'Exercise sheets for patients.' },
    { name: 'Orchard Lane Coffee Club', raw: 'SQ *ORCHARD LANE COFFEE CLUB', kind: 'coffee', price: 2_200, interval: 'monthly', on: 'card', day: 15, usedDaysAgo: 4 },
    { name: 'Lantern Row', raw: 'LANTERN ROW VIDEO', kind: 'video', price: 1_799, interval: 'monthly', on: 'card', day: 28, was: { price: 1_549, monthsAgo: 4 }, usedDaysAgo: 1 },
    { name: 'Quillfeather Audiobooks', raw: 'QUILLFEATHER AUDIOBOOKS', kind: 'audiobooks', price: 1_495, interval: 'monthly', on: 'card', day: 5, usedDaysAgo: 9 },
    { name: 'Fieldglass Daily', raw: 'FIELDGLASS DAILY NEWS', kind: 'newspaper', price: 350, interval: 'weekly', on: 'card', day: 1, weekday: 1, usedDaysAgo: 2 },
    { name: 'Pocket Atlas Languages', raw: 'POCKET ATLAS LANGUAGES', kind: 'language', price: 1_299, interval: 'monthly', on: 'card', day: 19, usedDaysAgo: 40 },
    { name: 'Hushwood Music', raw: 'HUSHWOOD MUSIC', kind: 'music', price: 1_199, interval: 'monthly', on: 'card', day: 2, usedDaysAgo: 0 },
    { name: 'Nightjar Games', raw: 'NIGHTJAR GAMES', kind: 'games', price: 999, interval: 'monthly', on: 'card', day: 23, usedDaysAgo: 18 },
    { name: 'Stillpond Meditation', raw: 'STILLPOND MEDITATION APP', kind: 'meditation', price: 1_099, interval: 'monthly', on: 'card', day: 31, cancelUrl: 'https://stillpond.example/account' },
    { name: 'Kestrel Private Network', raw: 'KESTREL VPN', kind: 'vpn', price: 649, interval: 'monthly', on: 'card', day: 17, usedDaysAgo: 11 },
    { name: 'Tidewater Razor', raw: 'TIDEWATER RAZOR CO', kind: 'razor', price: 2_100, interval: 'quarterly', on: 'card', day: 10, usedDaysAgo: 6 },
    { name: 'Cloudberry Locker', raw: 'CLOUDBERRY LOCKER', kind: 'cloud', price: 299, interval: 'monthly', on: 'card', day: 6, usedDaysAgo: 0 },
    { name: 'Paperkite Passwords', raw: 'PAPERKITE PASSWORDS', kind: 'passwords', price: 3_588, interval: 'yearly', on: 'card', day: 20, lastPaidMonthsAgo: 1, usedDaysAgo: 1 },
    { name: 'Fernglass Field Guides', raw: 'FERNGLASS FIELD GUIDES TRIAL', kind: 'nature', price: 799, interval: 'monthly', on: 'card', day: 1, trialEndsIn: 4, cancelUrl: 'https://fernglass.example/trial' }
  ] satisfies SampleSub[] as SampleSub[],

  /** Household bills. `range` makes the amount move, like a power bill. */
  bills: [
    { name: 'Rent, Montford Avenue', raw: 'MONTFORD PROPERTY RENT', category: 'home', amount: 139_500, day: 1 },
    { name: 'French Broad Electric', raw: 'FRENCH BROAD ELECTRIC', category: 'utilities', amount: 7_420, range: [5_210, 11_890], day: 30 },
    { name: 'Asheville Water', raw: 'ASHEVILLE WATER DEPT', category: 'utilities', amount: 3_864, range: [3_310, 4_480], day: 9 },
    { name: 'Swift Hollow Fiber', raw: 'SWIFT HOLLOW FIBER INTERNET', category: 'utilities', amount: 5_500, day: 14 },
    { name: 'Bellwether Wireless', raw: 'BELLWETHER WIRELESS', category: 'utilities', amount: 4_200, day: 4 },
    { name: 'Old Fort Auto Insurance', raw: 'OLD FORT AUTO INSURANCE', category: 'insurance', amount: 9_635, day: 22 }
  ] as { name: string; raw: string; category: CategoryId; amount: number; range?: [number, number]; day: number }[],

  shops: [
    { name: 'Haywood Street Market', raw: 'HAYWOOD STREET MARKET #112', category: 'groceries', on: 'card', perMonth: 4.3, range: [4_180, 9_640], weekday: 6 },
    { name: 'Sunny Knob Grocer', raw: 'SUNNY KNOB GROCER 0044', category: 'groceries', on: 'card', perMonth: 4.6, range: [860, 3_480] },
    { name: 'Blue Heron', raw: 'SQ *BLUE HERON 0921', category: 'coffee', on: 'card', perMonth: 13, prices: [425, 475, 525, 525, 650, 875] },
    { name: 'Penny Whistle Cafe', raw: 'TST* PENNY WHISTLE CAFE', category: 'coffee', on: 'card', perMonth: 4, prices: [500, 575, 950, 1_125] },
    { name: 'Lexington Taqueria', raw: 'TST* LEXINGTON TAQUERIA', category: 'dining', on: 'card', perMonth: 3.4, range: [1_120, 2_640] },
    { name: 'Two Spoons Noodle House', raw: 'TWO SPOONS NOODLE HOUSE', category: 'dining', on: 'card', perMonth: 2.6, range: [1_460, 3_900] },
    { name: 'River Arts Pizza', raw: 'SQ *RIVER ARTS PIZZA', category: 'dining', on: 'card', perMonth: 2.6, range: [1_350, 3_420] },
    { name: 'The Low Bridge Tavern', raw: 'LOW BRIDGE TAVERN', category: 'dining', on: 'card', perMonth: 2, range: [1_800, 5_600] },
    { name: 'Copperhead Fuel', raw: 'COPPERHEAD FUEL 2207', category: 'transport', on: 'card', perMonth: 3.6, range: [2_840, 4_390] },
    { name: 'City Deck Parking', raw: 'CITY DECK PARKING', category: 'transport', on: 'card', perMonth: 4.2, prices: [200, 400, 600] },
    { name: 'Merrimon Pharmacy', raw: 'MERRIMON PHARMACY 03', category: 'health', on: 'card', perMonth: 2.4, range: [540, 3_860] },
    { name: 'Copper Comb Salon', raw: 'SQ *COPPER COMB SALON', category: 'health', on: 'card', perMonth: 0.7, prices: [5_800, 6_400] },
    { name: 'Tinker and Sons Hardware', raw: 'TINKER & SONS HARDWARE', category: 'household', on: 'card', perMonth: 1.6, range: [680, 6_240] },
    { name: 'Weaverville General Store', raw: 'WEAVERVILLE GENERAL STORE', category: 'household', on: 'card', perMonth: 2.6, range: [740, 4_620] },
    { name: 'Loose Thread Clothing', raw: 'LOOSE THREAD CLOTHING', category: 'clothing', on: 'card', perMonth: 1.3, range: [2_200, 8_900] },
    { name: 'Orange Peel Records', raw: 'SQ *ORANGE PEEL RECORDS', category: 'fun', on: 'card', perMonth: 1.2, range: [1_200, 4_100] },
    { name: 'Fine Arts Cinema', raw: 'FINE ARTS CINEMA', category: 'fun', on: 'card', perMonth: 1.8, prices: [1_150, 1_650, 2_300] },
    { name: 'Malaprop Lane Books', raw: 'MALAPROP LANE BOOKS', category: 'reading', on: 'card', perMonth: 1.3, range: [900, 3_800] },
    { name: 'Cash withdrawal', raw: 'ATM WITHDRAWAL PATTON AVE', category: 'other', on: 'checking', perMonth: 1.2, prices: [4_000, 6_000] },
    { name: 'Asheville Post Office', raw: 'ASHEVILLE POST OFFICE', category: 'other', on: 'card', perMonth: 1, range: [480, 2_150] }
  ] as SampleShop[],

  /** Things that happened once. `daysAgo`, or a day in the latest June. */
  events: [
    { name: 'Beaucatcher Auto Repair', raw: 'BEAUCATCHER AUTO REPAIR', category: 'transport', on: 'checking', amount: -86_420, daysAgo: 97, note: 'Alternator and front brakes.' },
    { name: 'Loose Thread Clothing', raw: 'LOOSE THREAD CLOTHING REFUND', category: 'clothing', on: 'card', amount: 6_450, daysAgo: 16, refund: true, note: 'Sent the coat back.' },
    { name: 'Gullwing Airlines', raw: 'GULLWING AIRLINES', category: 'travel', on: 'card', amount: -41_880, june: 2 },
    { name: 'Harbor Lamp Inn', raw: 'HARBOR LAMP INN MAINE', category: 'travel', on: 'card', amount: -61_200, june: 13 },
    { name: 'Casco Ferry', raw: 'CASCO FERRY LINE', category: 'travel', on: 'card', amount: -3_450, june: 14 },
    { name: 'Tin Dory Kitchen', raw: 'TST* TIN DORY KITCHEN', category: 'travel', on: 'card', amount: -7_260, june: 14 },
    { name: 'Spruce Point Bicycles', raw: 'SPRUCE POINT BICYCLES', category: 'travel', on: 'card', amount: -5_600, june: 15 },
    { name: 'Tin Dory Kitchen', raw: 'TST* TIN DORY KITCHEN', category: 'travel', on: 'card', amount: -5_485, june: 16 },
    { name: 'Lupine Gallery', raw: 'LUPINE GALLERY SHOP', category: 'travel', on: 'card', amount: -3_800, june: 16 },
    { name: 'Harbor Lamp Inn', raw: 'HARBOR LAMP INN MAINE REFUND', category: 'travel', on: 'card', amount: 15_300, june: 21, refund: true, note: '1 night back after the storm.' }
  ] as { name: string; raw: string; category: CategoryId; on: 'card' | 'checking'; amount: number; daysAgo?: number; june?: number; refund?: boolean; note?: string }[]
};
