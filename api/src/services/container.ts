import { attachmentRepository } from '../repositories/attachment-repository'
import { replyRepository } from '../repositories/reply-repository'
import { ticketRepository } from '../repositories/ticket-repository'
import { userRepository } from '../repositories/user-repository'
import { AttachmentService } from './attachment-service'
import { AuthService } from './auth-service'
import { TicketService } from './ticket-service'

export const authService = new AuthService(userRepository)
export const ticketService = new TicketService(ticketRepository, replyRepository, userRepository)
export const attachmentService = new AttachmentService(attachmentRepository, ticketService)
