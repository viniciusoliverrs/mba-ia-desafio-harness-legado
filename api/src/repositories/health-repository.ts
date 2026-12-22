import { prisma } from './prisma'

export const healthRepository = {
  async ping() {
    await prisma.$queryRaw`SELECT 1`
  },
}
