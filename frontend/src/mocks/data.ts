/**
 * Seed data for the dev-only mock data layer (`npm run dev:mock`). Shapes
 * match src/lib/types.ts so the UI behaves the same on the real API. Never
 * bundled into a build.
 */
import type {
  BlacklistEntry,
  Category,
  LocalizedText,
  Order,
  OrderStatus,
  Product,
  ProductVariant,
  Review,
  Settings,
} from '@/lib/types'

const L = (fr: string, en: string, ar: string): LocalizedText => ({ fr, en, ar })

export const settings: Settings = {
  storeName: 'NasserNet',
  whatsappNumber: '+212600000000',
  deliveryFee: 35,
  freeDeliveryThreshold: 499,
  announcementBanner: L(
    'Livraison gratuite dès 499 MAD · Paiement à la livraison partout au Maroc',
    'Free delivery from 499 MAD · Cash on delivery across Morocco',
    'توصيل مجاني ابتداءً من 499 درهم · الدفع عند الاستلام في جميع أنحاء المغرب',
  ),
  socialLinks: {
    facebook: 'https://facebook.com/',
    instagram: 'https://instagram.com/',
    tiktok: 'https://tiktok.com/',
    youtube: null,
  },
  business: { legalName: '', email: '', address: '', ice: '', rc: '' },
}

export const categories: Category[] = [
  ['fashion', L('Mode', 'Fashion', 'الأزياء')],
  ['shoes', L('Chaussures', 'Shoes', 'الأحذية')],
  ['electronics', L('Audio & high-tech', 'Audio & tech', 'الصوتيات والتقنية')],
  ['phones', L('Téléphones', 'Phones', 'الهواتف')],
  ['home', L('Maison & cuisine', 'Home & kitchen', 'المنزل والمطبخ')],
  ['beauty', L('Beauté', 'Beauty', 'الجمال')],
  ['watches', L('Montres & lunettes', 'Watches & eyewear', 'الساعات والنظارات')],
  ['bags', L('Sacs', 'Bags', 'الحقائب')],
].map(([slug, name], i) => ({
  id: `cat-${slug}`,
  slug: slug as string,
  name: name as LocalizedText,
  image: `local:photos/category-${slug}`,
  order: i + 1,
}))

type Seed = {
  slug: string
  cat: string
  title: LocalizedText
  description: LocalizedText
  before: number
  after: number
  stock: number
  rating: number
  ratingCount: number
  sold: number
  featured?: boolean
  ageDays: number
  variants?: ProductVariant[]
}

const sizes = (list: string[], color: string | null = null): ProductVariant[] =>
  list.map((size) => ({ size, color }))

const seeds: Seed[] = [
  {
    slug: 'kaftan-zellige',
    cat: 'fashion',
    title: L('Caftan brodé Majorelle', 'Majorelle embroidered kaftan', 'قفطان مطرز ماجوريل'),
    description: L(
      'Caftan en crêpe fluide, galon doré brodé à la main sur le devant et les manches. Coupe droite, se porte avec ou sans ceinture.',
      'Flowing crepe kaftan with hand-embroidered gold trim along the front and sleeves. Straight cut, worn with or without a belt.',
      'قفطان من الكريب الانسيابي بشريط ذهبي مطرز يدويًا على الواجهة والأكمام. قصة مستقيمة تُلبس بحزام أو بدونه.',
    ),
    before: 890,
    after: 649,
    stock: 4,
    rating: 4.8,
    ratingCount: 126,
    sold: 412,
    featured: true,
    ageDays: 12,
    variants: sizes(['S', 'M', 'L', 'XL']),
  },
  {
    slug: 'kaftan-emerald',
    cat: 'fashion',
    title: L('Caftan émeraude Fès', 'Fès emerald kaftan', 'قفطان فاس الزمردي'),
    description: L(
      'Satin émeraude, sfifa dorée et boutons tressés. Doublure respirante pour les longues soirées.',
      'Emerald satin with gold sfifa trim and braided buttons. Breathable lining for long evenings.',
      'ساتان زمردي مع سفيفة ذهبية وأزرار مضفورة. بطانة تسمح بمرور الهواء للسهرات الطويلة.',
    ),
    before: 1190,
    after: 990,
    stock: 18,
    rating: 4.7,
    ratingCount: 64,
    sold: 158,
    ageDays: 3,
    variants: sizes(['S', 'M', 'L']),
  },
  {
    slug: 'djellaba-sand',
    cat: 'fashion',
    title: L('Djellaba lin sable', 'Sand linen djellaba', 'جلابة كتان رملية'),
    description: L(
      'Djellaba en lin lavé, légère et facile à entretenir. Capuche et poches latérales.',
      'Washed linen djellaba, light and easy to care for. Hood and side pockets.',
      'جلابة من الكتان المغسول، خفيفة وسهلة العناية. بقلنسوة وجيوب جانبية.',
    ),
    before: 590,
    after: 459,
    stock: 32,
    rating: 4.5,
    ratingCount: 41,
    sold: 97,
    ageDays: 40,
    variants: sizes(['M', 'L', 'XL', 'XXL']),
  },
  {
    slug: 'sneaker-urban',
    cat: 'shoes',
    title: L('Baskets Urban gris perle', 'Urban sneakers, pearl grey', 'حذاء رياضي أوربان رمادي'),
    description: L(
      'Tige en mesh respirant, semelle amortissante et lacets plats. Taille normalement.',
      'Breathable mesh upper, cushioned sole and flat laces. True to size.',
      'جزء علوي من شبك يسمح بالتهوية، نعل مريح ورباط مسطح. المقاس عادي.',
    ),
    before: 499,
    after: 349,
    stock: 22,
    rating: 4.6,
    ratingCount: 210,
    sold: 640,
    featured: true,
    ageDays: 60,
    variants: sizes(['39', '40', '41', '42', '43', '44']),
  },
  {
    slug: 'sneaker-runner',
    cat: 'shoes',
    title: L('Running Atlas rouge', 'Atlas running shoes, red', 'حذاء الجري أطلس أحمر'),
    description: L(
      'Chaussure de course légère (240 g), drop 8 mm, semelle en caoutchouc adhérente.',
      'Lightweight running shoe (240 g), 8 mm drop, grippy rubber outsole.',
      'حذاء جري خفيف (240 غ)، فرق ارتفاع 8 مم، نعل مطاطي ثابت.',
    ),
    before: 650,
    after: 429,
    stock: 3,
    rating: 4.4,
    ratingCount: 88,
    sold: 301,
    ageDays: 8,
    variants: sizes(['40', '41', '42', '43']),
  },
  {
    slug: 'babouche-saffron',
    cat: 'shoes',
    title: L('Babouches cuir safran', 'Saffron leather babouches', 'بلغة جلدية بلون الزعفران'),
    description: L(
      'Cuir de chèvre tanné à Fès, coutures à la main, semelle souple.',
      'Goat leather tanned in Fès, hand-stitched, soft sole.',
      'جلد ماعز مدبوغ في فاس، خياطة يدوية ونعل لين.',
    ),
    before: 260,
    after: 199,
    stock: 45,
    rating: 4.9,
    ratingCount: 302,
    sold: 1120,
    featured: true,
    ageDays: 90,
    variants: sizes(['38', '39', '40', '41', '42', '43']),
  },
  {
    slug: 'headphones-studio',
    cat: 'electronics',
    title: L(
      'Casque Studio ANC noir',
      'Studio ANC headphones, black',
      'سماعة ستوديو بعزل الضوضاء سوداء',
    ),
    description: L(
      'Réduction de bruit active, 40 h d’autonomie, charge USB-C, coussinets mémoire de forme.',
      'Active noise cancelling, 40 h battery, USB-C charging, memory-foam cushions.',
      'عزل نشط للضوضاء، بطارية 40 ساعة، شحن USB-C، وسائد من الإسفنج المرن.',
    ),
    before: 1290,
    after: 899,
    stock: 9,
    rating: 4.7,
    ratingCount: 175,
    sold: 530,
    featured: true,
    ageDays: 25,
  },
  {
    slug: 'headphones-sky',
    cat: 'electronics',
    title: L('Casque sans fil Sky', 'Sky wireless headphones', 'سماعة سكاي اللاسلكية'),
    description: L(
      'Bluetooth 5.3, 30 h d’autonomie, pliable avec housse de transport.',
      'Bluetooth 5.3, 30 h battery, folds into a carry pouch.',
      'بلوتوث 5.3، بطارية 30 ساعة، قابلة للطي مع حقيبة.',
    ),
    before: 549,
    after: 379,
    stock: 27,
    rating: 4.3,
    ratingCount: 59,
    sold: 188,
    ageDays: 5,
  },
  {
    slug: 'speaker-mini',
    cat: 'electronics',
    title: L('Enceinte Bluetooth Mini', 'Mini Bluetooth speaker', 'مكبر صوت بلوتوث صغير'),
    description: L(
      'Son 360°, résistante aux éclaboussures (IPX6), 12 h d’autonomie.',
      '360° sound, splash resistant (IPX6), 12 h battery.',
      'صوت 360 درجة، مقاوم للرذاذ (IPX6)، بطارية 12 ساعة.',
    ),
    before: 399,
    after: 249,
    stock: 2,
    rating: 4.5,
    ratingCount: 97,
    sold: 402,
    ageDays: 14,
  },
  {
    slug: 'phone-pro',
    cat: 'phones',
    title: L(
      'Smartphone Nova 6,7" 256 Go',
      'Nova 6.7" smartphone, 256 GB',
      'هاتف نوفا 6.7 بوصة 256 جيجا',
    ),
    description: L(
      'Écran AMOLED 120 Hz, triple capteur 50 MP, batterie 5000 mAh, double SIM. Garantie 12 mois.',
      '120 Hz AMOLED screen, 50 MP triple camera, 5000 mAh battery, dual SIM. 12-month warranty.',
      'شاشة AMOLED بتردد 120 هرتز، كاميرا ثلاثية 50 ميغابكسل، بطارية 5000 مللي أمبير، شريحتان. ضمان 12 شهرًا.',
    ),
    before: 3990,
    after: 3290,
    stock: 11,
    rating: 4.6,
    ratingCount: 143,
    sold: 260,
    featured: true,
    ageDays: 2,
    variants: [
      { size: null, color: 'Bleu nuit' },
      { size: null, color: 'Graphite' },
    ],
  },
  {
    slug: 'earbuds-air',
    cat: 'phones',
    title: L('Écouteurs sans fil Air', 'Air true wireless earbuds', 'سماعات إير اللاسلكية'),
    description: L(
      'Écouteurs sans fil, boîtier de charge compact, 24 h d’écoute au total.',
      'True wireless earbuds, compact charging case, 24 h total listening.',
      'سماعات لاسلكية بعلبة شحن صغيرة، 24 ساعة استماع إجمالية.',
    ),
    before: 349,
    after: 219,
    stock: 60,
    rating: 4.2,
    ratingCount: 220,
    sold: 980,
    ageDays: 30,
  },
  {
    slug: 'smartwatch-sport',
    cat: 'phones',
    title: L('Montre connectée Sport', 'Sport smartwatch', 'ساعة ذكية رياضية'),
    description: L(
      'Suivi cardio et sommeil, GPS, 7 jours d’autonomie, bracelet silicone.',
      'Heart-rate and sleep tracking, GPS, 7-day battery, silicone strap.',
      'تتبع نبضات القلب والنوم، GPS، بطارية 7 أيام، سوار سيليكون.',
    ),
    before: 790,
    after: 549,
    stock: 14,
    rating: 4.4,
    ratingCount: 71,
    sold: 233,
    ageDays: 6,
  },
  {
    slug: 'teapot-silver',
    cat: 'home',
    title: L('Théière berrad ciselée', 'Engraved berrad teapot', 'براد منقوش'),
    description: L(
      'Théière en maillechort ciselé, 1 L, poignée isolée. Pour le thé à la menthe de tous les jours.',
      'Engraved nickel-silver teapot, 1 L, insulated handle. For everyday mint tea.',
      'براد من المعدن المنقوش، 1 لتر، مقبض عازل. لأتاي النعناع كل يوم.',
    ),
    before: 320,
    after: 239,
    stock: 38,
    rating: 4.8,
    ratingCount: 188,
    sold: 870,
    featured: true,
    ageDays: 120,
  },
  {
    slug: 'tajine-clay',
    cat: 'home',
    title: L('Tajine en terre cuite Safi', 'Safi clay tajine', 'طاجين فخاري من آسفي'),
    description: L(
      'Terre cuite émaillée de Safi, 30 cm, compatible gaz et four. Pour 4 à 6 personnes.',
      'Glazed Safi clay, 30 cm, gas and oven safe. Serves 4 to 6.',
      'فخار آسفي المزجج، 30 سم، صالح للغاز والفرن. يكفي من 4 إلى 6 أشخاص.',
    ),
    before: 220,
    after: 169,
    stock: 5,
    rating: 4.7,
    ratingCount: 132,
    sold: 590,
    ageDays: 75,
  },
  {
    slug: 'lantern-brass',
    cat: 'home',
    title: L('Lanterne en laiton ajouré', 'Pierced brass lantern', 'فانوس نحاسي مخرم'),
    description: L(
      'Lanterne suspendue en laiton martelé et verre dépoli, ampoule E27 non incluse.',
      'Hanging lantern in hammered brass and frosted glass, E27 bulb not included.',
      'فانوس معلق من النحاس المطروق والزجاج المصنفر، المصباح E27 غير مرفق.',
    ),
    before: 690,
    after: 529,
    stock: 7,
    rating: 4.9,
    ratingCount: 45,
    sold: 120,
    ageDays: 1,
  },
  {
    slug: 'perfume-rose',
    cat: 'beauty',
    title: L('Eau de parfum Rose de Kelâa', 'Kelâa Rose eau de parfum', 'عطر ورد قلعة مكونة'),
    description: L(
      'Rose de la vallée du Dadès, notes de musc blanc et de bois de cèdre. 100 ml.',
      'Rose from the Dadès valley, with white musk and cedarwood. 100 ml.',
      'ورد وادي دادس مع لمسات المسك الأبيض وخشب الأرز. 100 مل.',
    ),
    before: 450,
    after: 329,
    stock: 19,
    rating: 4.6,
    ratingCount: 112,
    sold: 377,
    featured: true,
    ageDays: 20,
  },
  {
    slug: 'argan-cream',
    cat: 'beauty',
    title: L(
      'Crème visage à l’argan bio',
      'Organic argan face cream',
      'كريم الوجه بزيت الأركان العضوي',
    ),
    description: L(
      'Huile d’argan pressée à froid d’Essaouira, texture légère, sans parfum ajouté. 50 ml.',
      'Cold-pressed argan oil from Essaouira, light texture, no added fragrance. 50 ml.',
      'زيت أركان معصور على البارد من الصويرة، قوام خفيف، بدون عطر مضاف. 50 مل.',
    ),
    before: 189,
    after: 139,
    stock: 80,
    rating: 4.5,
    ratingCount: 260,
    sold: 1450,
    ageDays: 50,
  },
  {
    slug: 'perfume-oud',
    cat: 'beauty',
    title: L('Eau de parfum Oud ambré', 'Amber oud eau de parfum', 'عطر العود العنبري'),
    description: L(
      'Oud, ambre et safran. Sillage chaud et tenace. 80 ml.',
      'Oud, amber and saffron. Warm and long-lasting. 80 ml.',
      'عود وعنبر وزعفران. أثر دافئ يدوم طويلاً. 80 مل.',
    ),
    before: 520,
    after: 520,
    stock: 24,
    rating: 4.8,
    ratingCount: 39,
    sold: 90,
    ageDays: 4,
  },
  {
    slug: 'watch-classic',
    cat: 'watches',
    title: L('Montre classique cuir', 'Classic leather watch', 'ساعة كلاسيكية بسوار جلدي'),
    description: L(
      'Boîtier doré 40 mm, mouvement quartz japonais, bracelet cuir véritable, étanche 3 ATM.',
      '40 mm gold-tone case, Japanese quartz movement, genuine leather strap, 3 ATM water resistant.',
      'علبة ذهبية 40 مم، حركة كوارتز يابانية، سوار جلد طبيعي، مقاومة للماء 3 ATM.',
    ),
    before: 790,
    after: 499,
    stock: 6,
    rating: 4.5,
    ratingCount: 84,
    sold: 211,
    featured: true,
    ageDays: 33,
  },
  {
    slug: 'sunglasses-aviator',
    cat: 'watches',
    title: L('Lunettes de soleil polarisées', 'Polarised sunglasses', 'نظارات شمسية مستقطبة'),
    description: L(
      'Verres polarisés UV400, monture acétate, étui rigide inclus.',
      'UV400 polarised lenses, acetate frame, hard case included.',
      'عدسات مستقطبة UV400، إطار أسيتات، مع علبة صلبة.',
    ),
    before: 299,
    after: 179,
    stock: 50,
    rating: 4.3,
    ratingCount: 66,
    sold: 340,
    ageDays: 10,
  },
  {
    slug: 'watch-steel',
    cat: 'watches',
    title: L('Montre acier minimaliste', 'Minimal steel watch', 'ساعة فولاذية بسيطة'),
    description: L(
      'Acier inoxydable brossé 38 mm, verre minéral, bracelet milanais.',
      'Brushed stainless steel 38 mm, mineral glass, mesh strap.',
      'فولاذ مقاوم للصدأ 38 مم، زجاج معدني، سوار شبكي.',
    ),
    before: 690,
    after: 590,
    stock: 0,
    rating: 4.4,
    ratingCount: 28,
    sold: 74,
    ageDays: 70,
  },
  {
    slug: 'handbag-cognac',
    cat: 'bags',
    title: L('Sac à main cuir cognac', 'Cognac leather handbag', 'حقيبة يد جلدية بلون الكونياك'),
    description: L(
      'Cuir pleine fleur, fermoir doré, compartiment zippé et bandoulière amovible.',
      'Full-grain leather, gold clasp, zipped compartment and removable shoulder strap.',
      'جلد طبيعي كامل، مشبك ذهبي، جيب بسحاب وحزام كتف قابل للإزالة.',
    ),
    before: 790,
    after: 559,
    stock: 8,
    rating: 4.7,
    ratingCount: 91,
    sold: 276,
    featured: true,
    ageDays: 15,
  },
  {
    slug: 'backpack-city',
    cat: 'bags',
    title: L('Sac à dos City 20 L', 'City backpack 20 L', 'حقيبة ظهر سيتي 20 لتر'),
    description: L(
      'Toile déperlante, poche ordinateur 15", dos rembourré.',
      'Water-repellent canvas, 15" laptop sleeve, padded back.',
      'قماش طارد للماء، جيب لحاسوب 15 بوصة، ظهر مبطن.',
    ),
    before: 399,
    after: 289,
    stock: 31,
    rating: 4.6,
    ratingCount: 150,
    sold: 505,
    ageDays: 7,
  },
  {
    slug: 'handbag-noir',
    cat: 'bags',
    title: L('Sac cabas noir', 'Black tote bag', 'حقيبة تسوق سوداء'),
    description: L(
      'Simili-cuir texturé, grand volume, pochette intérieure assortie.',
      'Textured faux leather, roomy, matching inner pouch.',
      'جلد صناعي محبب، سعة كبيرة، مع جيب داخلي مطابق.',
    ),
    before: 450,
    after: 349,
    stock: 12,
    rating: 4.2,
    ratingCount: 47,
    sold: 133,
    ageDays: 45,
  },
]

const NOW = Date.now()
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()

export const products: Product[] = seeds.map((s, i) => ({
  id: `p-${String(i + 1).padStart(3, '0')}`,
  slug: s.slug,
  title: s.title,
  description: s.description,
  categoryId: `cat-${s.cat}`,
  images: [`local:products/${s.slug}-1`, `local:products/${s.slug}-2`],
  priceBefore: s.before,
  priceAfter: s.after,
  discountPercent: Math.round(((s.before - s.after) / s.before) * 100),
  stock: s.stock,
  variants: s.variants ?? [],
  isActive: true,
  isFeatured: s.featured ?? false,
  views: s.sold * 9 + 40,
  clicks: s.sold * 3 + 12,
  soldCount: s.sold,
  ratingAvg: s.rating,
  ratingCount: s.ratingCount,
  quantityOffers:
    i % 3 === 0
      ? [
          { qty: 2, price: Math.round((s.after * 2 * 0.88) / 5) * 5 },
          { qty: 3, price: Math.round((s.after * 3 * 0.8) / 5) * 5 },
        ]
      : [],
  boughtTogether: [
    `p-${String(((i + 5) % seeds.length) + 1).padStart(3, '0')}`,
    `p-${String(((i + 11) % seeds.length) + 1).padStart(3, '0')}`,
  ],
  createdAt: daysAgo(s.ageDays),
  updatedAt: daysAgo(Math.max(0, s.ageDays - 1)),
}))

const reviewers = [
  'Salma B.',
  'Youssef A.',
  'Khadija E.',
  'Omar T.',
  'Imane R.',
  'Hamza L.',
  'Nadia K.',
  'Mehdi Z.',
]
const comments = [
  'Reçu en 2 jours à Casablanca, conforme aux photos. Le livreur a appelé avant de passer.',
  'Très bonne qualité pour le prix. Je recommande.',
  'وصلني الطلب بسرعة والجودة ممتازة، شكرا.',
  'Good value, delivery to Agadir took three days. Paid cash at the door, no issues.',
  'La taille correspond bien. Emballage soigné.',
  'منتج رائع والتعامل محترم. سأطلب مرة أخرى.',
  'Exactly as described. Customer service answered on WhatsApp within minutes.',
  'Couleur un peu plus foncée qu’en photo mais très satisfaite.',
]

export const reviews: Review[] = products.flatMap((p, pi) =>
  Array.from({ length: 3 + (pi % 4) }, (_, i) => {
    const rating = Math.max(
      2,
      Math.min(5, Math.round(p.ratingAvg + (i % 3 === 2 ? -1 : i % 2 ? 0 : 0.3))),
    )
    return {
      id: `r-${p.id}-${i}`,
      productId: p.id,
      authorName: reviewers[(pi + i) % reviewers.length]!,
      rating,
      comment: comments[(pi * 3 + i) % comments.length]!,
      photos: i === 1 ? [p.images[1]!] : [],
      verifiedBuyer: i % 3 !== 2,
      status: (i === 0 && pi % 5 === 0 ? 'pending' : 'approved') as Review['status'],
      createdAt: daysAgo(i * 6 + (pi % 7) + 1),
    }
  }),
)

const cities = [
  'Casablanca',
  'Rabat',
  'Marrakech',
  'Fès',
  'Tanger',
  'Agadir',
  'Oujda',
  'Meknès',
  'Kénitra',
  'Tétouan',
]
const names = [
  'Salma Bennani',
  'Youssef Alaoui',
  'Khadija El Idrissi',
  'Omar Tazi',
  'Imane Rami',
  'Hamza Lahlou',
  'Nadia Kettani',
  'Mehdi Zniber',
  'Sara Ouazzani',
  'Anas Berrada',
]
const statuses: OrderStatus[] = [
  'new',
  'new',
  'confirmed',
  'shipped',
  'delivered',
  'delivered',
  'cancelled',
  'no_answer',
  'confirmed',
  'new',
  'returned',
  'out_for_delivery',
  'postponed',
  'delivered',
]
const sources: (Order['attribution'] & object)[] = [
  {
    source: 'facebook',
    medium: 'paid',
    campaign: 'kaftan-ramadan',
    content: null,
    landingPath: '/lp/kaftan-zellige',
  },
  {
    source: 'tiktok',
    medium: 'paid',
    campaign: 'audio-winter',
    content: null,
    landingPath: '/lp/headphones-studio',
  },
  { source: 'instagram', medium: 'social', campaign: null, content: null, landingPath: '/' },
  { source: 'google', medium: 'cpc', campaign: 'brand', content: null, landingPath: '/shop' },
]

export const blacklist: BlacklistEntry[] = [
  {
    id: 'bl-1',
    phone: '0612349011',
    reason: 'Refused 3 parcels',
    createdAt: daysAgo(12),
  },
]

export const orders: Order[] = Array.from({ length: 36 }, (_, i) => {
  const a = products[(i * 7) % products.length]!
  const b = products[(i * 11 + 3) % products.length]!
  const items = [
    {
      productId: a.id,
      title: a.title,
      price: a.priceAfter,
      qty: 1 + (i % 2),
      variant: a.variants[0] ?? null,
    },
    ...(i % 3 === 0
      ? [{ productId: b.id, title: b.title, price: b.priceAfter, qty: 1, variant: null }]
      : []),
  ]
  const subtotal = items.reduce((s, it) => s + it.price * it.qty, 0)
  const deliveryFee = subtotal >= settings.freeDeliveryThreshold ? 0 : settings.deliveryFee
  const created = new Date(NOW - i * 7.3 * 3_600_000).toISOString()
  return {
    id: `o-${i + 1}`,
    publicCode: `NN-2026-${String(1240 - i).padStart(6, '0')}`,
    items,
    customer: {
      fullName: names[i % names.length]!,
      // Every 12th order reuses a phone, so duplicate flags have something to show.
      phone: `06${String(12345678 + (i % 12) * 1111).slice(0, 8)}`,
      city: cities[i % cities.length]!,
      address: `${12 + i} Rue ${['Ibn Batouta', 'Hassan II', 'Al Massira', 'Zerktouni'][i % 4]}`,
      notes: i % 4 === 0 ? 'Appeler avant de livrer' : '',
    },
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
    paymentMethod: 'cod',
    status: statuses[i % statuses.length]!,
    adminNotes: '',
    lang: (['fr', 'ar', 'en'] as const)[i % 3]!,
    callAttempts: ['no_answer', 'postponed'].includes(statuses[i % statuses.length]!)
      ? 1 + (i % 3)
      : 0,
    lastCallAt: null,
    nextCallAt: ['no_answer', 'postponed'].includes(statuses[i % statuses.length]!)
      ? new Date(NOW + ((i % 5) - 2) * 3_600_000).toISOString()
      : null,
    attribution: i % 5 === 4 ? null : sources[i % sources.length]!,
    createdAt: created,
    updatedAt: created,
  }
})
