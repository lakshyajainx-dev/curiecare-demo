# CurieCare

A prescription pad and patient record for small clinics in India. The doctor writes a prescription once; the patient keeps it, and decides which other doctor can see it.

**Live:** https://curiecare-demo.vercel.app. Choose "As a doctor" or "As a patient" to look around with made-up people.

**Status, 30 December 2026:** new and working, but no real clinic has used it yet. CurieCare began at BITS Pilani in 2025. This is a fresh build made with AI assistance, not the original app. The earlier two-screen demo is kept at `/demo`.

## What it does

- **Clinic:** daily queue with tokens, patients, vitals, fees, follow-ups, templates, repeat prescriptions, team logins, full download of records.
- **Prescription:** prints on A4 or A5 with the doctor's registration number, dosing in English and Hindi, and a QR code that shows whether the paper is genuine, replaced or cancelled.
- **Patient:** private link by WhatsApp, medicines for today, family members in one account, sharing with a time limit, and a list of who looked.

## Rules the server enforces

1. A doctor cannot add patients until the owner has checked their registration number.
2. An issued prescription can never be edited. The database refuses. Corrections make a new one.
3. Records are never joined by phone number or name. A patient joins a clinic's record only through that clinic's private link.
4. Another clinic's records open only with the patient's permission, checked against the clock on every read, and every look is shown to the patient. All of this goes through one function, `outsideRecords` in `src/app.js`.
5. If a medicine is prescribed again, the patient sees it once, so nobody takes it twice.

## What it does not do

- **It does not check drug interactions, dose limits, pregnancy, or kidney or liver disease.** The allergy check covers a few common families only.
- It is for visits in person, not video or phone consultations.
- Doctor checks are done by hand. There is no link to the medical register or to ABHA.
- It sends no SMS or email. Links and reminders open in WhatsApp for a person to send.
- The privacy notice and Hindi wording have not yet been reviewed by a lawyer or a doctor.

## Run it

Needs Node 24.

```
npm ci
npm run dev     # http://localhost:4320, with a database in a local folder
npm test
```

In production it needs `DATABASE_URL` (Postgres) and `SETUP_CODE_SHA256`, the SHA-256 of a code you choose. Open `/start` with that code to make the owner account.

There is no framework. `src/core.js` is the small engine, `src/app.js` the pages and access rules, `src/medicine.js` the dosing words and safety checks. Font: Figtree (SIL Open Font License).
