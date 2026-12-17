import { Router } from 'express';
import {
  getCart,
  addItem,
  mergeCart,
  updateItemQuantity,
  removeItem,
  clearCart,
} from '../controllers/cartController.js';
import { authenticate, rejectDemoAdminWrite } from '../middleware/auth.js';

const router = Router();

// All cart endpoints require user authentication
router.use(authenticate, rejectDemoAdminWrite);

router.get('/', getCart);
router.post('/items', addItem);
router.post('/merge', mergeCart);
router.patch('/items/:id', updateItemQuantity);
router.delete('/items/:id', removeItem);
router.delete('/', clearCart);

export default router;
