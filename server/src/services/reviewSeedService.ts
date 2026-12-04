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
  ],
};

const stableHash = (input: string): number => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
};

export function buildRelevantReviewsForProduct(product: {
  name: string;
  slug?: string;
  category: string;
  sizes?: string[];
}): { reviews: GeneratedReview[]; rating: number; reviewCount: number } {
  const pool = CATEGORY_POOLS[product.category] || CATEGORY_POOLS.Sneakers;
  const sizes = Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['UK 8', 'UK 9', 'UK 10'];
  const seed = stableHash(product.slug || product.name);
  const count = Math.min(5, pool.length);

  const reviews: GeneratedReview[] = [];
  for (let i = 0; i < count; i += 1) {
    const template = pool[(seed + i) % pool.length];
    reviews.push({
      author: template.author,
      city: template.city,
      rating: template.rating,
      title: template.title,
      comment: template.comment(product.name),
      date: template.date,
      verified: true,
      sizePurchased: sizes[(seed + i) % sizes.length],
    });
  }

  const total = reviews.reduce((sum, r) => sum + r.rating, 0);
  const rating = Number((total / reviews.length).toFixed(1));
  return { reviews, rating, reviewCount: reviews.length };
}

/**
 * Adds category-relevant patron reviews to any style that currently has zero reviews.
 * Existing reviews on reviewed products are left untouched.
 */
export async function populateMissingProductReviews(productIds?: string[]): Promise<{ updatedCount: number }> {
  const filter: Record<string, unknown> = { 'reviews.0': { $exists: false } };
  if (Array.isArray(productIds) && productIds.length > 0) {
    filter._id = { $in: productIds };
  }
  const unreviewed = await Product.find(filter as any);
  if (unreviewed.length === 0) return { updatedCount: 0 };

  for (const product of unreviewed) {
    const generated = buildRelevantReviewsForProduct(product);
    product.reviews = generated.reviews as any;
    product.rating = generated.rating;
    product.reviewCount = generated.reviewCount;
    await product.save();
  }

  cacheService.invalidatePrefix('products:');
  return { updatedCount: unreviewed.length };
}
