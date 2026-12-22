import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  const adminPasswordHash = await bcrypt.hash('Admin@123', 10)
  const agentPasswordHash = await bcrypt.hash('Agente@123', 10)
  const customerPasswordHash = await bcrypt.hash('Cliente@123', 10)

  const admin = await prisma.user.upsert({
    where: { email: 'admin@balcao.dev' },
    update: {},
    create: {
      name: 'Admin',
      email: 'admin@balcao.dev',
      passwordHash: adminPasswordHash,
      role: 'admin',
    },
  })

  const agent = await prisma.user.upsert({
    where: { email: 'agente@balcao.dev' },
    update: {},
    create: {
      name: 'Ana Atendente',
      email: 'agente@balcao.dev',
      passwordHash: agentPasswordHash,
      role: 'agent',
    },
  })

  const customer = await prisma.user.upsert({
    where: { email: 'cliente@balcao.dev' },
    update: {},
    create: {
      name: 'Carlos Cliente',
      email: 'cliente@balcao.dev',
      passwordHash: customerPasswordHash,
      role: 'customer',
    },
  })

  const initialTickets = [
    {
      title: 'Não consigo emitir a segunda via do boleto',
      description: 'Quando clico em segunda via aparece uma tela em branco. Preciso pagar até sexta.',
      customerId: customer.id,
    },
    {
      title: 'Erro ao salvar o perfil',
      description: 'Ao alterar o telefone no perfil aparece a mensagem "erro inesperado".',
      status: 'in_progress' as const,
      category: 'technical' as const,
      priority: 'medium' as const,
      triageStatus: 'done' as const,
      customerId: customer.id,
      assigneeId: agent.id,
      replies: {
        create: [{ authorId: agent.id, body: 'Oi, Carlos! Já estamos olhando o problema.' }],
      },
    },
    {
      title: 'Dúvida sobre troca de senha',
      description: 'Qual o tamanho mínimo de senha que o sistema aceita?',
      status: 'resolved' as const,
      category: 'account' as const,
      priority: 'low' as const,
      triageStatus: 'done' as const,
      customerId: customer.id,
      assigneeId: agent.id,
      replies: {
        create: [
          { authorId: agent.id, body: 'A senha precisa ter pelo menos 8 caracteres.' },
          { authorId: customer.id, body: 'Obrigado!' },
        ],
      },
    },
  ]

  for (const data of initialTickets) {
    const existing = await prisma.ticket.findFirst({
      where: { title: data.title, customerId: customer.id },
      select: { id: true },
    })
    if (!existing) {
      await prisma.ticket.create({ data })
    }
  }

  console.log(`seed ok: ${admin.email}, ${agent.email}, ${customer.email}`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
