import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import {
  NotificationChannel,
  NotificationPayload,
} from './notification-channel.interface';

@Injectable()
export class EmailChannel implements NotificationChannel {
  readonly name = 'email' as const;
  private readonly logger = new Logger(EmailChannel.name);
  private readonly resend: Resend | null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const key = this.config.get<string>('RESEND_API_KEY');
    this.resend = key ? new Resend(key) : null;
    this.from = this.config.get<string>('EMAIL_FROM')!;
  }

  isEnabled(prefs: Record<string, unknown>): boolean {
    return prefs.email === true; // opt-in
  }

  async send(payload: NotificationPayload): Promise<void> {
    if (!this.resend) {
      this.logger.debug(
        `Email channel not configured (no RESEND_API_KEY); skipping "${payload.title}"`,
      );
      return;
    }

    try {
      await this.resend.emails.send({
        from: this.from,
        to: payload.userEmail,
        subject: payload.title,
        html: this.render(payload),
      });
    } catch (e) {
      this.logger.error(`Failed to send email: ${(e as Error).message}`);
    }
  }

  private render(payload: NotificationPayload): string {
    return `
      <div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto">
        <h2 style="color:#111">${payload.title}</h2>
        <p style="color:#444;line-height:1.5">${payload.body}</p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0"/>
        <p style="color:#999;font-size:12px">Subscription Tracker</p>
      </div>
    `;
  }
}
