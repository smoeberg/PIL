import test from "node:test";
import assert from "node:assert/strict";
import { decryptSmtpPassword, encryptSmtpPassword, renderEmailTemplate } from "./email-service.js";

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
