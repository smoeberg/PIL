// E-maillevering til magic links og undervisningsinvitationer. Uden
// SMTP-konfiguration logges e-mails i stedet for at blive sendt – det gør
// lokal udvikling mulig, men en produktion skal altid have SMTP sat op.
import nodemailer from "nodemailer";

export type Mailer = {
  sendMail(input: { to: string; subject: string; text: string }): Promise<boolean>;
  sendTemplateMail?(input: {
    to: string;
    key: "magic_link" | "invitation";
    variables: Record<string, string>;
    version?: number;
    fallback: { subject: string; text: string };
  }): Promise<boolean>;
};

export function createMailerFromEnv(log: { info(msg: string): void; warn(msg: string): void }): Mailer {
  const host = process.env.SMTP_HOST;
  if (!host) {
    return {
      async sendMail(input) {
        log.warn(`SMTP er ikke konfigureret – e-mail til ${input.to} blev IKKE sendt: ${input.subject}`);
        return false;
      },
    };
  }
  const port = Number(process.env.SMTP_PORT ?? 587);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth:
      process.env.SMTP_USER && process.env.SMTP_PASSWORD
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined,
  });
  const from = process.env.SMTP_FROM;
  if (!from) {
    throw new Error("SMTP_FROM skal være sat, når SMTP_HOST er konfigureret.");
  }
  return {
    async sendMail(input) {
      await transporter.sendMail({ from, to: input.to, subject: input.subject, text: input.text });
      log.info(`Mailserveren accepterede e-mail til ${input.to}: ${input.subject}`);
      return true;
    },
  };
}

export const magicLinkEmail = (link: string) => ({
  subject: "Dit log ind-link til Pil",
  text: `Hej\n\nKlik på linket for at logge ind i Pil. Linket kan kun bruges én gang og udløber efter 15 minutter:\n\n${link}\n\nHvis du ikke har bedt om linket, kan du ignorere denne e-mail.\n`,
});

export const invitationEmail = (teacherName: string, loginUrl: string) => ({
  subject: "Du er inviteret som elev i Pil",
  text: `Hej\n\n${teacherName} har inviteret dig som elev i Pil. Log ind med denne e-mailadresse for at acceptere invitationen:\n\n${loginUrl}\n`,
});
