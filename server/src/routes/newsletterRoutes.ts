import { Router } from 'express';
import { subscribeNewsletter } from '../controllers/inquiryController.js';

const router = Router();

router.post('/subscribe', subscribeNewsletter);

export default router;
