// REST API (JSON). All weights are in kilograms.
import { Router } from 'express';
import exerciseRoutes from './exercises.js';
import routineRoutes from './routines.js';
import workoutRoutes from './workouts.js';
import progressRoutes from './progress.js';
import adminRoutes from './admin.js';

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));
router.get('/me', (req, res) => {
  const u = req.user;
  res.json({ user: u ? { id: u.id, email: u.email, displayName: u.display_name, role: u.role, unit: u.unit, barWeightKg: u.bar_weight_kg } : null });
});

router.use(exerciseRoutes);
router.use(routineRoutes);
router.use(workoutRoutes);
router.use(progressRoutes);
router.use('/admin', adminRoutes);

export default router;
