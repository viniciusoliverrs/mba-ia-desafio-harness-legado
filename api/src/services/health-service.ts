import { healthRepository } from '../repositories/health-repository'

export const healthService = {
  async checkDatabase() {
    await healthRepository.ping()
  },
}
