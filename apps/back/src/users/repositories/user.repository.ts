import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/index.js';
import type { Channel } from '../../messaging/index.js';
import type { User } from '../models/user.js';

const USER_FIELDS = {
  id: true,
  companyId: true,
  channel: true,
  externalId: true,
  language: true,
} as const;

/**
 * Users: who is registered, on which channel, with which identity, in which
 * language, and when they last got a summary. Used directly by other modules (exported by
 * UsersModule). Uses Prisma directly, like every repository of the app.
 */
@Injectable()
export class UserRepository {
  constructor(private readonly prismaService: PrismaService) {}

  findById(id: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: { id },
      select: USER_FIELDS,
    });
  }

  /** `null` when nobody is registered with this identity on this channel. */
  findByIdentity(channel: Channel, externalId: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: { channel_externalId: { channel, externalId } },
      select: USER_FIELDS,
    });
  }

  /** When the user last got a summary of their tickets (registered: then). */
  async findLastSummaryAt(userId: string): Promise<Date> {
    const { lastSummaryAt } = await this.prismaService.user.findUniqueOrThrow({
      where: { id: userId },
      select: { lastSummaryAt: true },
    });
    return lastSummaryAt;
  }

  async saveLastSummaryAt(userId: string, at: Date): Promise<void> {
    await this.prismaService.user.update({
      where: { id: userId },
      data: { lastSummaryAt: at },
    });
  }
}
