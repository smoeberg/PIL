import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@pil/database";
import { createDatabaseMailer, decryptSmtpPassword, encryptSmtpPassword, renderEmailTemplate } from "./email-service.js";
import { platformProfileTemplateVariables, requirePlatformSenderName } from "./platform-profile.js";

test("SMTP password encryption uses authenticated AES-GCM ciphertext", () => {
  process.env.SMTP_CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  const encrypted = encryptSmtpPassword("a secret password");
  assert.notEqual(encrypted, "a secret password");
  assert.equal(decryptSmtpPassword(encrypted), "a secret password");
  const parts = encrypted.split(":");
  parts[2] = `${parts[2][0] === "A" ? "B" : "A"}${parts[2].slice(1)}`;
  assert.throws(() => decryptSmtpPassword(parts.join(":")));
});

test("HTML template variables are escaped and text variables remain literal", () => {
  assert.equal(
    renderEmailTemplate("<p>{{name}}</p>", { name: "<script>alert(1)</script>" }, true),
    "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
  );
  assert.equal(renderEmailTemplate("Hej {{name}}", { name: "Alma & Bo" }), "Hej Alma & Bo");
});

test("template rendering rejects unknown placeholders", () => {
  assert.throws(() => renderEmailTemplate("Hej {{missing}}", {}), /Ukendt mailskabelonvariabel/);
});

test("template rendering rejects unclosed placeholders", () => {
  assert.throws(() => renderEmailTemplate("Hej {{link", { link: "https://pil.example" }), /uafsluttet variabel/);
});


test("queued invitation uses the template version captured when it was queued", async () => {
  const active = {
    id: "template-id", version: 2, subject: "Current", textBody: "Current",
    htmlBody: null, key: "invitation", locale: "da-DK", updatedAt: new Date(),
  };
  const oldRevision = {
    id: "revision-id", templateId: "template-id", version: 1,
    subject: "Old {{teacherName}}", textBody: "Old {{teacherName}} {{loginUrl}}",
    htmlBody: null, createdAt: new Date(),
  };
  let requestedVersion: number | undefined;
  const prisma = {
    emailTemplate: { findUnique: async () => active },
    emailTemplateRevision: {
      findUnique: async ({ where }: { where: { templateId_version: { version: number } } }) => {
        requestedVersion = where.templateId_version.version;
        return oldRevision;
      },
    },
    mailServerConfig: { findUnique: async () => null },
    platformProfile: { findUnique: async () => ({
      displayName: "Testvirksomhed", legalName: null, cvrNumber: null, addressLine1: null,
      postalCode: null, city: null, region: null, country: null, contactName: null,
      contactEmail: null, contactPhone: null, website: null,
    }) },
  } as unknown as PrismaClient;
  const mailer = createDatabaseMailer(prisma, { info: () => {}, warn: () => {} });
  const accepted = await mailer.sendTemplateMail({
    to: "test@example.test", key: "invitation", version: 1,
    variables: { teacherName: "Maria", loginUrl: "https://pil.example/login" },
    fallback: { subject: "Fallback", text: "Fallback" },
  });
  assert.equal(accepted, false);
  assert.equal(requestedVersion, 1);
});

test("platform profile variables expose missing fields explicitly", () => {
  const variables = platformProfileTemplateVariables({
    displayName: "Eksempelnavn", legalName: null, cvrNumber: null, addressLine1: null,
    postalCode: null, city: null, region: null, country: null, contactName: null,
    contactEmail: null, contactPhone: null, website: null,
  });
  assert.equal(variables.companyDisplayName, "Eksempelnavn");
  assert.equal(variables.companyLegalName, "Ikke konfigureret");
  assert.equal(variables.companyCvrNumber, "Ikke konfigureret");
});

test("email sender identity fails closed when no company name is configured", () => {
  assert.throws(() => requirePlatformSenderName(null), /virksomhedsprofil mangler/);
  assert.throws(() => requirePlatformSenderName({
    displayName: null, legalName: null, cvrNumber: null, addressLine1: null,
    postalCode: null, city: null, region: null, country: null, contactName: null,
    contactEmail: null, contactPhone: null, website: null,
  }), /virksomhedsprofil mangler/);
  assert.equal(requirePlatformSenderName({
    displayName: "Visningsnavn", legalName: "Juridisk navn", cvrNumber: null,
    addressLine1: null, postalCode: null, city: null, region: null, country: null,
    contactName: null, contactEmail: null, contactPhone: null, website: null,
  }), "Visningsnavn");
  assert.equal(requirePlatformSenderName({
    displayName: null, legalName: "Juridisk navn", cvrNumber: null,
    addressLine1: null, postalCode: null, city: null, region: null, country: null,
    contactName: null, contactEmail: null, contactPhone: null, website: null,
  }), "Juridisk navn");
});
