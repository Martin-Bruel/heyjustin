import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/index.js';
import type { ConnectionLink } from '../models/connection-link.js';

/**
 * The one-time links to the page where a company connects Pennylane
 * (decision 034). Their code is hashed here, on its way to the database:
 * only the link holds it, so the table alone connects no company.
 */
@Injectable()
export class ConnectionLinkRepository {
  constructor(private readonly prismaService: PrismaService) {}

  async add(link: {
    companyId: string;
    code: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.prismaService.connectionLink.create({
      data: {
        companyId: link.companyId,
        codeHash: hashOf(link.code),
        expiresAt: link.expiresAt,
      },
    });
  }

  async findConnectionLinkByCode(code: string): Promise<ConnectionLink | null> {
    return this.prismaService.connectionLink.findUnique({
      where: { codeHash: hashOf(code) },
      select: { id: true, companyId: true, expiresAt: true, usedAt: true },
    });
  }

  async markUsed(linkId: string, at: Date): Promise<void> {
    await this.prismaService.connectionLink.update({
      where: { id: linkId },
      data: { usedAt: at },
    });
  }
}

/**
 * A plain SHA-256: the code is 32 random bytes, too many to try them all
 * (unlike a phone number, which would need an HMAC).
 */
function hashOf(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}
