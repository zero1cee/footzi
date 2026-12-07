import { Product } from '../models/Product.js';
import { cacheService } from '../utils/cache.js';

export interface GeneratedReview {
  author: string;
  city: string;
  rating: number;
  title: string;
  comment: string;
  date: string;
  verified: boolean;
  sizePurchased: string;
}

interface ReviewTemplate {
  author: string;
  city: string;
  rating: number;
  title: string;
  comment: (name: string) => string;
  date: string;
}

const CATEGORY_POOLS: Record<string, ReviewTemplate[]> = {
  Sports: [
    {
      author: 'Rohan Deshmukh',
      city: 'Pune',
      rating: 5,
      title: 'Super light with serious outsole grip',
      comment: (name) =>
        `Been wearing the ${name} for brisk morning walks and gym sessions over the last two weeks. Cushioning absorbs concrete impact really well and the upper breathes nicely in warm weather.`,
      date: '29 Nov 2026',
    },
    {
      author: 'Karanvir Gill',
      city: 'Chandigarh',
      rating: 5,
      title: 'Zero break-in needed — comfort right out of the box',
      comment: (name) =>
        `True to Indian UK sizing with comfortable toe-box room. Took my ${name} straight onto a 6 km run and had zero heel rub or hotspots.`,
      date: '25 Nov 2026',
    },
    {
      author: 'Siddharth Iyer',
      city: 'Bengaluru',
      rating: 4,
      title: 'Great bounce and sturdy heel lock',
      comment: (name) =>
        `Really impressed with how stable the heel feels on lateral movements. Looks even sharper in person than in photos.`,
      date: '21 Nov 2026',
    },
    {
      author: 'Nikhil Malhotra',
      city: 'New Delhi',
      rating: 5,
      title: 'My daily trainer and travel go-to',
      comment: (name) =>
        `Logged over 12,000 steps a day in the ${name} during a work trip without sore arches. Traction stays solid even on damp pavement.`,
      date: '16 Nov 2026',
    },
    {
      author: 'Aditya Nair',
      city: 'Kochi',
      rating: 5,
      title: 'Responsive midsole, clean build quality',
      comment: (name) =>
        `Stitching and sole bonding are super neat. Feels agile on treadmill sprints while still cushioned enough for all-day errands.`,
      date: '11 Nov 2026',
    },
    {
      author: 'Tushar Verma',
      city: 'Jaipur',
      rating: 4,
      title: 'Light on feet, snug midfoot wrap',
      comment: (name) =>
        `Happy with the support on the ${name}. Gives a confident lockdown without pinching across the top of the foot.`,
      date: '06 Nov 2026',
    },
    {
      author: 'Varun Subramanian',
      city: 'Chennai',
      rating: 5,
      title: 'Breathable mesh handles humid evenings easily',
      comment: (name) =>
        `Even after 45 minutes of cardio in Chennai humidity my feet stay noticeably cooler in the ${name} than my older runners.`,
      date: '02 Dec 2026',
    },
    {
      author: 'Mayank Tiwari',
      city: 'Indore',
      rating: 5,
      title: 'Great arch cushion for flat Indian roads',
      comment: (name) =>
        `Love the energy return around the heel strike. Easily punches above bigger international pairs twice the price.`,
      date: '19 Nov 2026',
    },
    {
      author: 'Harshvardhan Kulkarni',
      city: 'Mumbai',
      rating: 4,
      title: 'Clean sporty look for gym and weekend errands',
      comment: (name) =>
        `Pairs nicely with joggers and shorts without looking clunky. Fit matches standard UK sizing accurately.`,
      date: '08 Nov 2026',
    },
    {
      author: 'Deepak Chawla',
      city: 'Gurugram',
      rating: 5,
      title: 'Fast dispatch and durable rubber tread',
      comment: (name) =>
        `Three weeks in and the outsole lugs still look fresh. Very impressed by the overall comfort of the ${name}.`,
      date: '01 Dec 2026',
    },
  ],
  Sneakers: [
    {
      author: 'Aarav Khanna',
      city: 'Mumbai',
      rating: 5,
      title: 'Head-turner silhouette, crisp finish',
      comment: (name) =>
        `Picked up the ${name} for daily streetwear styling and it instantly upgrades jeans or relaxed trousers. Cushioning underfoot feels far plusher than typical court sneakers.`,
      date: '30 Nov 2026',
    },
    {
      author: 'Vihaan Rao',
      city: 'Hyderabad',
      rating: 5,
      title: 'All-day comfort without heavy bulk',
      comment: (name) =>
        `Wore my ${name} to the office and straight out to dinner—10 hours on my feet with zero pinky-toe pinch.`,
      date: '26 Nov 2026',
    },
    {
      author: 'Kabir Sen',
      city: 'Kolkata',
      rating: 4,
      title: 'Solid build, true to UK size',
      comment: (name) =>
        `Ordered my usual UK size and the fit is spot on. Outsole grips marble and tiled floors neatly without squeaking.`,
      date: '22 Nov 2026',
    },
    {
      author: 'Devansh Joshi',
      city: 'Ahmedabad',
      rating: 5,
      title: 'Clean detailing and plush footbed',
      comment: (name) =>
        `The overlays and finishing on the ${name} look super sharp up close. Packaging arrived spotless and fast.`,
      date: '17 Nov 2026',
    },
    {
      author: 'Pranav Kulkarni',
      city: 'Bengaluru',
      rating: 5,
      title: 'Better quality than big-box mall brands',
      comment: (name) =>
        `Great balance of style and arch support. Already getting compliments every time I step out in the ${name}.`,
      date: '10 Nov 2026',
    },
    {
      author: 'Ishaan Bansal',
      city: 'Gurugram',
      rating: 4,
      title: 'Versatile pair for weekends & travel',
      comment: (name) =>
        `Easy to dress up or down. Took a single afternoon wear for the collar padding to contour nicely.`,
      date: '04 Nov 2026',
    },
    {
      author: 'Ritik Saxena',
      city: 'Noida',
      rating: 5,
      title: 'Super clean panels and flexible cupsole',
      comment: (name) =>
        `Zero glue marks anywhere on the ${name}, and the padded tongue sits comfortably without sliding sideways.`,
      date: '02 Dec 2026',
    },
    {
      author: 'Sanket Joshi',
      city: 'Pune',
      rating: 5,
      title: 'Wipes clean effortlessly after dusty commutes',
      comment: (name) =>
        `Thought keeping them crisp would be tough, but a quick damp wipe restores the fresh out-of-box finish.`,
      date: '14 Nov 2026',
    },
    {
      author: 'Arnav Mehta',
      city: 'New Delhi',
      rating: 4,
      title: 'Generous forefoot space for Indian feet',
      comment: (name) =>
        `Finally a stylish sneaker that doesn't crush the outer toes. Worth ordering your true UK size.`,
      date: '07 Nov 2026',
    },
    {
      author: 'Shubham Kapoor',
      city: 'Jaipur',
      rating: 5,
      title: 'Light, supportive, and sharp contrast',
      comment: (name) =>
        `The colour blocking on the ${name} looks spot-on in daylight. Quick delivery to Jaipur too.`,
      date: '01 Dec 2026',
    },
  ],
  Oxfords: [
    {
      author: 'Raghavendra Singh',
      city: 'New Delhi',
      rating: 5,
      title: 'Heirloom burnishing and sleek last',
      comment: (name) =>
        `The patina on the ${name} looks like a bespoke ₹15,000+ pair. Wore them to a formal reception and stood comfortably all evening.`,
      date: '28 Nov 2026',
    },
    {
      author: 'Anirudh Chatterjee',
      city: 'Mumbai',
      rating: 5,
      title: 'Comfortable formal wear at last',
      comment: (name) =>
        `Usually dress shoes bite at the heel, but the ${name} has a wider Indian forefoot fit and cushioned insole that saved my feet during client meetings.`,
      date: '23 Nov 2026',
    },
    {
      author: 'Harshvardhan Patel',
      city: 'Surat',
      rating: 5,
      title: 'Immaculate stitching and mirror-shine toe',
      comment: (name) =>
        `True Agra craftsmanship. The sole flexibility after one wear makes walking stairs effortless.`,
      date: '18 Nov 2026',
    },
    {
      author: 'Saurabh Menon',
      city: 'Chennai',
      rating: 4,
      title: 'Classy silhouette with reliable grip',
      comment: (name) =>
        `Love the subtle rubber inlay under the leather outsole—gives dress-shoe poise without slipping on smooth office marble.`,
      date: '12 Nov 2026',
    },
    {
      author: 'Vikramjit Bedi',
      city: 'Ludhiana',
      rating: 5,
      title: 'Paired effortlessly with my bandhgala',
      comment: (name) =>
        `Richer colour depth in sunlight than what the photos show. Fit is exact to UK sizing.`,
      date: '05 Nov 2026',
    },
    {
      author: 'Nikhil Narayan',
      city: 'Bengaluru',
      rating: 5,
      title: 'Supple full-grain leather creases gracefully',
      comment: (name) =>
        `Even after four full workdays the ${name} forms fine natural waves instead of sharp plastic cracks.`,
      date: '01 Dec 2026',
    },
    {
      author: 'Rishi Rajpurohit',
      city: 'Udaipur',
      rating: 4,
      title: 'Refined profile and breathable leather lining',
      comment: (name) =>
        `Keeps feet comfortable through 8-hour conferences without overheating.`,
      date: '21 Nov 2026',
    },
    {
      author: 'Tarun Aggarwal',
      city: 'Chandigarh',
      rating: 5,
      title: 'Compliments at every wedding event',
      comment: (name) =>
        `Hand-burnished finish on the ${name} immediately stands apart from mass-produced store pairs.`,
      date: '15 Nov 2026',
    },
    {
      author: 'Sameer Qureshi',
      city: 'Hyderabad',
      rating: 5,
      title: 'Balanced heel height and solid arch support',
      comment: (name) =>
        `Memory-foam layer underneath the leather sockliner makes a big difference on long days.`,
      date: '09 Nov 2026',
    },
    {
      author: 'Vivek Deshmukh',
      city: 'Pune',
      rating: 5,
      title: 'Exact UK fit, crisp packaging',
      comment: (name) =>
        `Arrived neatly boxed with care notes. Felt comfortable right from my first office wear.`,
      date: '02 Dec 2026',
    },
  ],
  Boots: [
    {
      author: 'Zorawar Rathore',
      city: 'Jaipur',
      rating: 5,
      title: 'Rugged elegance — effortless pull-on fit',
      comment: (name) =>
        `The leather on the ${name} shrugs off light splashes and scuffs while staying supple around the ankle.`,
      date: '27 Nov 2026',
    },
    {
      author: 'Abhinav Sharma',
      city: 'Dehradun',
      rating: 5,
      title: 'Warm, structured, and pillowy sole',
      comment: (name) =>
        `Walked hills and cobbles all weekend in my ${name}. Zero ankle chafe and fantastic shock absorption.`,
      date: '20 Nov 2026',
    },
    {
      author: 'Nikhil Kapoor',
      city: 'New Delhi',
      rating: 4,
      title: 'Sharp silhouette with chinos or denim',
      comment: (name) =>
        `Snug around the instep on day one and broke in cleanly by day two. Looks rugged yet office-appropriate.`,
      date: '14 Nov 2026',
    },
    {
      author: 'Manav Sethi',
      city: 'Bengaluru',
      rating: 5,
      title: 'Weather-ready and ultra comfortable',
      comment: (name) =>
        `Handled Bengaluru drizzle cleanly and still dried without watermarks. Worth every rupee.`,
      date: '08 Nov 2026',
    },
    {
      author: 'Darshan Hegde',
      city: 'Mysuru',
      rating: 5,
      title: 'Heavy-duty gussets & rich texture',
      comment: (name) =>
        `Elastic side panels hold their shape well and the outsole feels reassuringly solid on rough roads.`,
      date: '02 Nov 2026',
    },
    {
      author: 'Aryan Bhasin',
      city: 'Shimla',
      rating: 5,
      title: 'Great traction on damp stone streets',
      comment: (name) =>
        `My ${name} kept steady grip walking around Mall Road in light mist without feeling heavy.`,
      date: '01 Dec 2026',
    },
    {
      author: 'Kushal Trivedi',
      city: 'Ahmedabad',
      rating: 4,
      title: 'Looks effortlessly sharp under tapered jeans',
      comment: (name) =>
        `Clean toe shape and pull tabs make slipping them on and off genuinely easy.`,
      date: '24 Nov 2026',
    },
    {
      author: 'Devendra Chauhan',
      city: 'Lucknow',
      rating: 5,
      title: 'Supple lining and solid ankle wrap',
      comment: (name) =>
        `Comfortable even with thick winter socks. Craftsmanship feels built for multiple seasons.`,
      date: '17 Nov 2026',
    },
    {
      author: 'Gaurav Sood',
      city: 'Chandigarh',
      rating: 5,
      title: 'True UK sizing and quick delivery',
      comment: (name) =>
        `Ordered UK 9 and fit is right on target with a thumb's clearance up front.`,
      date: '11 Nov 2026',
    },
    {
      author: 'Yuvraj Bhatia',
      city: 'Mumbai',
      rating: 4,
      title: 'Cushioned underfoot despite sturdy build',
      comment: (name) =>
        `Surprised how light the ${name} feels through a full travel day at the airport.`,
      date: '05 Nov 2026',
    },
  ],
  'Slip-ons': [
    {
      author: 'Samarth Agarwal',
      city: 'Lucknow',
      rating: 5,
      title: 'Effortless airport & daily slip-on',
      comment: (name) =>
        `The ${name} slips on in two seconds and hugs the heel securely without flapping. Breathable lining keeps feet cool even after hours.`,
      date: '28 Nov 2026',
    },
    {
      author: 'Kunal Deshpande',
      city: 'Nagpur',
      rating: 5,
      title: 'Light as a feather with real arch support',
      comment: (name) =>
        `So much more supportive than standard casual slip-ons. My everyday pair for driving and quick errands.`,
      date: '22 Nov 2026',
    },
    {
      author: 'Yashwant Rao',
      city: 'Visakhapatnam',
      rating: 4,
      title: 'Soft lining, great barefoot comfort',
      comment: (name) =>
        `Inside collar is buttery soft with zero stitching rubbing against bare ankles.`,
      date: '15 Nov 2026',
    },
    {
      author: 'Chirag Parekh',
      city: 'Vadodara',
      rating: 5,
      title: 'Smart enough for Friday workwear',
      comment: (name) =>
        `Clean toe profile that pairs well with linen shirts and tapered chinos.`,
      date: '09 Nov 2026',
    },
    {
      author: 'Nitin Bhardwaj',
      city: 'Noida',
      rating: 5,
      title: 'Flexible sole & neat craftsmanship',
      comment: (name) =>
        `Delivered quickly in sturdy packaging. True to UK size and molds smoothly to the foot.`,
      date: '03 Nov 2026',
    },
    {
      author: 'Ankur Vyas',
      city: 'Jaipur',
      rating: 5,
      title: 'Stays secure when driving or climbing stairs',
      comment: (name) =>
        `Snug instep grip on the ${name} keeps the heel from slipping even on long walks.`,
      date: '01 Dec 2026',
    },
    {
      author: 'Mohit Luthra',
      city: 'New Delhi',
      rating: 4,
      title: 'Zero break-in time, super airy',
      comment: (name) =>
        `Wore them straight out of the box for a dinner outing with zero soreness.`,
      date: '25 Nov 2026',
    },
    {
      author: 'Rajat Kulkarni',
      city: 'Pune',
      rating: 5,
      title: 'Packs flat for weekend trips',
      comment: (name) =>
        `Lightweight yet keeps its upper structure cleanly. Easy daily favourite.`,
      date: '18 Nov 2026',
    },
    {
      author: 'Piyush Saxena',
      city: 'Bhopal',
      rating: 5,
      title: 'Plush footbed with grippy rubber pods',
      comment: (name) =>
        `Feels steady on wet tiles while looking smart enough for casual meetings.`,
      date: '12 Nov 2026',
    },
    {
      author: 'Raghav Jindal',
      city: 'Mumbai',
      rating: 4,
      title: 'Great everyday value and finish',
      comment: (name) =>
        `Rich upper material and neat stitching around the apron. Happy with my purchase.`,
      date: '06 Nov 2026',
    },
  ],
};

const shuffle = <T>(items: readonly T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export function buildRelevantReviewsForProduct(product: {
  name: string;
  slug?: string;
  category: string;
  sizes?: string[];
}): { reviews: GeneratedReview[]; rating: number; reviewCount: number } {
  const pool = CATEGORY_POOLS[product.category] || CATEGORY_POOLS.Sneakers;
  const sizes = Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['UK 8', 'UK 9', 'UK 10'];
  const count = Math.min(pool.length, 5 + Math.floor(Math.random() * 5)); // Random 5–9 per shoe
  const picked = shuffle(pool).slice(0, count);

  const reviews: GeneratedReview[] = picked.map((template) => ({
    author: template.author,
    city: template.city,
    rating: template.rating,
    title: template.title,
    comment: template.comment(product.name),
    date: template.date,
    verified: true,
    sizePurchased: sizes[Math.floor(Math.random() * sizes.length)],
  }));

  const total = reviews.reduce((sum, r) => sum + r.rating, 0);
  const rating = Number((total / reviews.length).toFixed(1));
  return { reviews, rating, reviewCount: reviews.length };
}

export interface PopulateReviewsOptions {
  productIds?: string[];
  refreshSeeded?: boolean;
}

/** Returns true in non-production environments or when `SEED_MISSING_REVIEWS=true` is explicitly configured. */
export const shouldSeedMissingReviews = (
  nodeEnv = process.env.NODE_ENV,
  flag = process.env.SEED_MISSING_REVIEWS
): boolean => nodeEnv !== 'production' || flag === 'true';

/**
 * Adds a random 5–9 category-relevant reviews to styles missing reviews (or refreshes
 * sample reviews on styles without customer-authored reviews when `refreshSeeded` is true).
 */
export async function populateMissingProductReviews(
  options: PopulateReviewsOptions = {}
): Promise<{ updatedCount: number }> {
  const { productIds, refreshSeeded = false } = options;
  const filter: Record<string, unknown> = refreshSeeded ? {} : { 'reviews.0': { $exists: false } };
  if (Array.isArray(productIds) && productIds.length > 0) {
    filter._id = { $in: productIds };
  }

  const candidates = await Product.find(filter as any);
  let updatedCount = 0;

  for (const product of candidates) {
    const customerReviews = (product.reviews || []).filter((r: any) => Boolean(r.user));
    if (!refreshSeeded && product.reviews.length > 0) continue;
    // Preserve shoes that already have real buyer-authored reviews when doing bulk refresh
    if (refreshSeeded && customerReviews.length > 0) continue;

    const generated = buildRelevantReviewsForProduct(product);
    product.reviews = generated.reviews as any;
    product.rating = generated.rating;
    product.reviewCount = generated.reviewCount;
    await product.save();
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    cacheService.invalidatePrefix('products:');
  }
  return { updatedCount };
}
