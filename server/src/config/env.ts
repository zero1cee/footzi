const DEV_JWT_SECRET = 'footzi_super_secret_jwt_key_development_only_change_in_prod';
const INSECURE_PUBLIC_SECRETS = new Set([
  DEV_JWT_SECRET,
  'footzi_taj_crafts_production_jwt_secret_2026',
  'footzi_order_link_secret_2026',
  'footzi_dedicated_order_link_secret_change_in_prod',
]);

export const isProduction = process.env.NODE_ENV === 'production';

/** Checks production environment invariants without exiting so tests can assert failure modes directly. */
export const findEnvProblems = (env: NodeJS.ProcessEnv = process.env): string[] => {
  const problems: string[] = [];

  if (!env.MONGODB_URI) {
    problems.push('MONGODB_URI is not set');
  }

  const jwtSecret = env.JWT_SECRET || '';
  if (jwtSecret.length < 32 || INSECURE_PUBLIC_SECRETS.has(jwtSecret)) {
    problems.push('JWT_SECRET must be a unique random string of at least 32 characters (not a repository placeholder)');
  }

  const orderSecret = env.ORDER_LINK_SECRET || '';
  if (orderSecret && (orderSecret.length < 32 || INSECURE_PUBLIC_SECRETS.has(orderSecret))) {
    problems.push('ORDER_LINK_SECRET must be at least 32 characters and not a repository placeholder');
  }

  if (env.ALLOW_DEMO_PAYMENT !== 'true') {
    const keyId = env.RAZORPAY_KEY_ID || '';
    const keySecret = env.RAZORPAY_KEY_SECRET || '';
    const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET || '';
    if (!keyId || keyId.includes('placeholder') || !keySecret || keySecret.includes('placeholder')) {
      problems.push('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured in production (or set ALLOW_DEMO_PAYMENT=true for showcase demos)');
    }
    if (!webhookSecret || webhookSecret.includes('placeholder')) {
      problems.push('RAZORPAY_WEBHOOK_SECRET must be configured in production (or set ALLOW_DEMO_PAYMENT=true for showcase demos)');
    }
  }

  return problems;
};

/**
 * In production the server refuses to start without real secrets, so it can never
 * silently run on defaults or placeholder strings committed to this repository.
 */
export const validateEnv = (): void => {
  if (!isProduction) return;

  const problems = findEnvProblems();

  if (problems.length > 0) {
    console.error('[Footzi Config] Refusing to start in production:');
    problems.forEach((p) => console.error(`  - ${p}`));
    process.exit(1);
  }
};

export const getJwtSecret = (): string => process.env.JWT_SECRET || DEV_JWT_SECRET;

/** Secret key used to sign and verify guest order lookup links. Decoupled from JWT_SECRET so secret rotation does not invalidate old email links. */
export const getOrderSecret = (): string => process.env.ORDER_LINK_SECRET || getJwtSecret();

/** Comma-separated list of allowed browser origins, e.g. "https://a.com,https://b.com". */
export const getCorsOrigins = (): string[] =>
  [
    ...(process.env.CORS_ORIGIN || (isProduction ? '' : 'http://localhost:5173')).split(','),
    // Render sets this to the service's public URL
    process.env.RENDER_EXTERNAL_URL || '',
  ]
    .map((o) => o.trim())
    .filter(Boolean);
