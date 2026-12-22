import { Router } from 'express';
import {
  register,
  login,
  googleAuth,
  getAuthConfig,
  logout,
  getMe,
  addAddress,
  updateProfile,
  updateAddress,
  deleteAddress,
  changePassword,
  forgotPassword,
  resetPassword,
} from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { requireTurnstileIfConfigured } from '../middleware/turnstile.js';

const router = Router();

// Public auth endpoints
router.get('/config', getAuthConfig);
router.post('/register', requireTurnstileIfConfigured, register);
router.post('/login', login);
router.post('/google', googleAuth);
router.post('/logout', logout);
router.post('/forgot-password', requireTurnstileIfConfigured, forgotPassword);
router.post('/reset-password', resetPassword);

// Protected endpoints
router.get('/me', authenticate, getMe);
router.patch('/profile', authenticate, updateProfile);
router.post('/change-password', authenticate, changePassword);
router.post('/addresses', authenticate, addAddress);
router.put('/addresses/:id', authenticate, updateAddress);
router.delete('/addresses/:id', authenticate, deleteAddress);

export default router;
