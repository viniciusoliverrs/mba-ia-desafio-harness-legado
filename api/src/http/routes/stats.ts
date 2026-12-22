import { Router } from 'express'
import { statsService } from '../../services/stats-service'
import { asyncHandler } from '../errors'
import { requireAuth, requireRole } from '../middlewares/auth'

const router = Router()

router.get(
  '/',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const stats = await statsService.getStats()
    res.json(stats)
  }),
)

export default router
