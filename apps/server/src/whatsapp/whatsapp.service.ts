import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { WhatsappSessionService } from '../whatsapp_session/whatsapp_session.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { createOtpMessage, otpCopyMessageNodes } from './template/template.js';
import { SendOtpDto } from './dto/send-otp.dto.js';
import { OtpTemplateService } from '../otp_template/otp_template.service.js';

/** Keep message audit logs for this many days, then delete them from the database */
export const MESSAGE_LOG_RETENTION_DAYS = 30;

const PURGE_INTERVAL_MS = 60 * 60 * 1000; // hourly

@Injectable()
export class WhatsappService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsappService.name);
  private purgeTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly sessionService: WhatsappSessionService,
    private readonly prisma: PrismaService,
    private readonly otpTemplateService: OtpTemplateService,
  ) {}

  onModuleInit() {
    void this.purgeExpiredMessageLogs();
    this.purgeTimer = setInterval(() => {
      void this.purgeExpiredMessageLogs();
    }, PURGE_INTERVAL_MS);
    this.purgeTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.purgeTimer) {
      clearInterval(this.purgeTimer);
      this.purgeTimer = undefined;
    }
  }

  /**
   * Sends an OTP code using the specified WhatsApp session, formatted with the user's OTP template
   */
  async sendOtpCode(
    body: SendOtpDto,
    sessionId: string,
    userId: string,
  ): Promise<{ messageId: string; recipientJid: string }> {
    const { phoneNumber, otp } = body;

    const [{ socket, jid, userId: senderJid }, template] = await Promise.all([
      this.getRecipient(sessionId, phoneNumber, userId),
      this.otpTemplateService.getEffectiveTemplate(userId),
    ]);
    const content = createOtpMessage(otp, template);

    const { generateWAMessageFromContent, generateMessageIDV2 } =
      await import('baileys');

    const message = generateWAMessageFromContent(jid, content, {
      userJid: senderJid,
      messageId: generateMessageIDV2(senderJid),
    });

    await socket.relayMessage(jid, message.message!, {
      messageId: message.key.id!,
      // The biz node is only needed for the interactive (copy button) variant
      ...(template.showCopyButton && { additionalNodes: otpCopyMessageNodes() }),
    });

    return {
      messageId: message.key.id!,
      recipientJid: jid,
    };
  }

  private async getRecipient(sessionId: string, phoneNumber: string, userId: string) {
    const socket = this.sessionService.getConnectedSocket(sessionId, userId);

    let number = phoneNumber.replace(/\D/g, '');

    // Bangladesh standard formatting: 01XXXXXXXXX -> 8801XXXXXXXXX
    if (number.startsWith('0')) {
      number = `880${number.slice(1)}`;
    }

    if (!/^\d{10,15}$/.test(number)) {
      throw new BadRequestException(
        'Invalid phone number. Ensure valid country code without special characters.',
      );
    }

    const [account] = (await socket.onWhatsApp(number)) ?? [];

    if (!account?.exists) {
      throw new BadRequestException(
        `Number ${number} is not registered on WhatsApp.`,
      );
    }

    return { socket, jid: account.jid, userId: socket.user!.id };
  }

  /**
   * Retrieves message logs from the last {@link MESSAGE_LOG_RETENTION_DAYS} days
   * for a given user's API keys and WhatsApp sessions
   */
  async getMessageLogs(userId?: string) {
    if (!userId) {
      return [];
    }

    // Opportunistic cleanup so stale rows do not linger between hourly runs
    void this.purgeExpiredMessageLogs();

    const cutoff = this.messageLogCutoff();

    const [userApiKeys, userSessions] = await Promise.all([
      this.prisma.apiKey.findMany({ where: { userId }, select: { id: true } }),
      this.prisma.whatsAppSessionRecord.findMany({ where: { userId }, select: { sessionId: true } }),
    ]);

    const keyIds = userApiKeys.map((k) => k.id);
    const sessionIds = userSessions.map((s) => s.sessionId);

    if (keyIds.length === 0 && sessionIds.length === 0) {
      return [];
    }

    return this.prisma.messageLog.findMany({
      where: {
        createdAt: { gte: cutoff },
        OR: [
          { apiKeyId: { in: keyIds } },
          { sessionId: { in: sessionIds } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Deletes message logs older than the retention window from the database */
  async purgeExpiredMessageLogs(now: Date = new Date()): Promise<number> {
    try {
      const { count } = await this.prisma.messageLog.deleteMany({
        where: { createdAt: { lt: this.messageLogCutoff(now) } },
      });
      if (count > 0) {
        this.logger.log(`Purged ${count} message log(s) older than ${MESSAGE_LOG_RETENTION_DAYS} days`);
      }
      return count;
    } catch (err) {
      this.logger.warn(
        `Failed to purge expired message logs: ${err instanceof Error ? err.message : String(err)}`,
      );
      return 0;
    }
  }

  private messageLogCutoff(now: Date = new Date()): Date {
    return new Date(now.getTime() - MESSAGE_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  }
}

