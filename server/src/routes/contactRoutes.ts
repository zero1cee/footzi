import { Router } from 'express';
import { submitContactInquiry } from '../controllers/inquiryController.js';
import { requireTurnstileIfConfigured } from '../middleware/turnstile.js';

const router = Router();

router.post('/', requireTurnstileIfConfigured, submitContactInquiry);

export default router;
