import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User, IUser } from '../models/User.js';
import { RevokedToken } from '../models/RevokedToken.js';
import { getCorsOrigins, getJwtSecret } from '../config/env.js';
import { readSessionCookie } from '../utils/sessionCookie.js';
import { isSharedDemoAccount } from '../config/demo.js';
import { hasPermission, isAdminRole, Permission } from '../config/rbac.js';

export { isAdminRole, hasPermission };

// Extend Express Request interface to include authenticated user
export interface AuthRequest extends Request {
  user?: IUser;
}

interface JwtPayload {
  id: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
  jti?: string;
}

const extractToken = (req: Request): { token?: string; fromCookie: boolean } => {
  const cookieToken = readSessionCookie(req);
  if (cookieToken) return { token: cookieToken, fromCookie: true };
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, fromCookie: false };
  }
  return { token: undefined, fromCookie: false };
};

const isAllowedOrigin = (req: Request): boolean => {
  const origin = req.headers.origin;
  if (!origin) return true;
  const normalized = origin.replace(/\/$/, '').toLowerCase();
  const allowed = new Set(getCorsOrigins().map((o) => o.replace(/\/$/, '').toLowerCase()));
  const host = req.get('host');
  if (host) {
    allowed.add(`${req.protocol}://${host}`.toLowerCase());
    allowed.add(`https://${host}`.toLowerCase());
  }
  return allowed.has(normalized);
};

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { token, fromCookie } = extractToken(req);

    if (!token) {
      res.status(401).json({
        error: 'Authentication required',
        message: 'No authentication session provided. Please log in.',
      });
      return;
    }

    // Defense-in-depth CSRF check for cookie-authenticated mutations
    if (fromCookie && !SAFE_METHODS.has(req.method) && !isAllowedOrigin(req)) {
      res.status(403).json({
        error: 'Cross-site request blocked',
        message: 'Request origin is not permitted for cookie-authenticated changes.',
      });
      return;
    }

    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] }) as JwtPayload;

    if (decoded.jti) {
      const revoked = await RevokedToken.exists({ jti: decoded.jti });
      if (revoked) {
        res.status(401).json({
          error: 'Session expired',
          message: 'You have signed out of this session. Please log in again.',
        });
        return;
      }
    }

    const user = await User.findById(decoded.id);

    if (!user) {
      res.status(401).json({
        error: 'Invalid session',
        message: 'The patron account associated with this token no longer exists.',
      });
      return;
    }

    // A password change or reset invalidates every token issued before it
    if (user.passwordChangedAt && decoded.iat && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      res.status(401).json({
        error: 'Session expired',
        message: 'Your password was changed. Please log in again.',
      });
      return;
    }

    req.user = user;
    next();
  } catch (error: any) {
    res.status(401).json({
      error: 'Authentication failed',
      message: error.name === 'TokenExpiredError' ? 'Token expired. Please log in again.' : 'Invalid token signature.',
    });
  }
};

/** Signs the user in when a valid cookie or token is sent, and carries on as a guest otherwise. */
export const optionalAuthenticate = async (req: AuthRequest, _res: Response, next: NextFunction): Promise<void> => {
  const { token, fromCookie } = extractToken(req);
  if (token) {
    if (fromCookie && !SAFE_METHODS.has(req.method) && !isAllowedOrigin(req)) {
      next();
      return;
    }
    try {
      const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as JwtPayload;
      if (decoded.jti && (await RevokedToken.exists({ jti: decoded.jti }))) {
        next();
        return;
      }
      const user = await User.findById(decoded.id);
      const stale = user?.passwordChangedAt && decoded.iat && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000);
      if (user && !stale) req.user = user;
    } catch {
      // An unusable token just means the caller is treated as a guest
    }
  }
  next();
};

/** Enforces fine-grained RBAC capability checks on top of admin/staff authentication. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

// Contact details of real customers and sensitive supplier/staff contacts are blanked for the public demo admin
const MASKED_KEYS = new Set([
  'email',
  'customerEmail',
  'phone',
  'customerPhone',
  'addressLine',
  'pincode',
  'customerName',
  'contactPerson',
  'actorEmail',
  'createdBy',
  'submittedBy',
  'approvedBy',
  'dispatchedBy',
  'receivedBy',
  'cancelledBy',
  'updatedBy',
]);
const MASKED_PERSON_PARENTS = new Set(['user', 'shippingAddress', 'customer', 'account', 'addresses']);
const MASKED_SUPPLIER_PARENTS = new Set(['supplier', 'supplierSnapshot']);

const maskValue = (key: string, value: string): string =>
  key.toLowerCase().includes('email') && value.includes('@')
    ? `${value[0]}***${value.slice(value.indexOf('@'))}`
    : '••••••';

const maskDeep = (node: any, parentKey = ''): any => {
  if (node === undefined || node === null) return node;
  if (Array.isArray(node)) return node.map((n) => maskDeep(n, parentKey));
  if (node && typeof node === 'object' && !(node instanceof Date) && typeof node.toHexString !== 'function') {
    const out: any = {};
    const isSupplierRecord = typeof node.code === 'string' && typeof node.contactPerson === 'string';
    const isTeamAudit = node.entityType === 'team';
    for (const [key, value] of Object.entries(node)) {
      const isPersonName = key === 'name' && MASKED_PERSON_PARENTS.has(parentKey);
      const isSupplierAddress =
        key === 'address' && (MASKED_SUPPLIER_PARENTS.has(parentKey) || isSupplierRecord);
      const isTeamPii = isTeamAudit && (key === 'entityNumber' || key === 'summary');
      out[key] =
        typeof value === 'string' && (MASKED_KEYS.has(key) || isPersonName || isSupplierAddress || isTeamPii)
          ? maskValue(isTeamPii ? 'email' : key, value)
          : maskDeep(value, key);
    }
    return out;
  }
  return node;
};

/** Hides names, emails, phones and street addresses in anything shown to a shared demo account. */
export const maskPersonalData = <T>(body: T): T =>
  body === undefined || body === null ? body : maskDeep(JSON.parse(JSON.stringify(body)));

/** Returns the response unchanged for real customers and staff, masked for the public demo accounts. */
export const forViewer = <T>(user: { email?: string; role?: string } | undefined | null, body: T): T =>
  isSharedDemoAccount(user) ? maskPersonalData(body) : body;

/** Blocks storefront mutations when authenticated as the read-only demo_admin account. */
export const rejectDemoAdminWrite = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (req.user?.role === 'demo_admin' && !SAFE_METHODS.has(req.method)) {
    res.status(403).json({
      error: 'Read-only demo: changes are disabled for this account.',
      message: 'The demo admin account is read-only. Sign in with the private admin account to make changes.',
    });
    return;
  }
  next();
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction): void => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (!isAdminRole(req.user.role)) {
    res.status(403).json({
      error: 'Access denied',
      message: 'Forbidden. Administrator privileges required to access this resource.',
    });
    return;
  }

  if (req.user.role === 'demo_admin') {
    if (!SAFE_METHODS.has(req.method)) {
      res.status(403).json({
        error: 'Read-only demo: changes are disabled for this account.',
        message: 'The demo admin account is read-only. Sign in with the private admin account to make changes.',
      });
      return;
    }

    // Mask customer contact details in everything this session reads
    const json = res.json.bind(res);
    res.json = (body: any) => json(body === undefined || body === null ? body : maskDeep(JSON.parse(JSON.stringify(body))));
  }

  next();
};

/** Enforces fine-grained RBAC capability checks on top of admin/staff authentication. */
export const requirePermission =
  (...permissions: Permission[]) =>
  (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const missing = permissions.filter((perm) => !hasPermission(req.user!.role, perm));
    if (missing.length > 0) {
      res.status(403).json({
        error: `Insufficient permissions: requires ${missing.join(', ')}.`,
        message: 'Your staff role is not permitted to perform this operation.',
      });
      return;
    }

    next();
  };
