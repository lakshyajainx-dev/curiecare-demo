# CurieCare

A prescription pad and patient record for small clinics in India. The doctor writes a prescription once; the patient keeps it, and decides which other doctor can see it.

**Live:** https://curiecare.vercel.app. Choose "As a doctor" or "As a patient" to look around with made-up people.

**Status, 30 December 2026:** new and working, but no real clinic has used it yet. CurieCare began at BITS Pilani in 2025. This is a fresh build made with AI assistance, not the original app. The earlier two-screen demo is kept at `/demo`.

## What it does

- **Clinic:** daily queue with tokens, bookings, patients, vitals, fees and receipts, follow-ups, templates, repeat prescriptions, team logins, more than one clinic per doctor, full download of records.
- **Reports:** PDFs and photos, stored encrypted, with test results drawn over time.
- **Less typing:** a shorthand box that fills the prescription form, and a reader that pulls numbers out of a report. Both follow fixed rules. The reader runs on the user's own device with free open-source software, so no report goes to an AI company. The doctor checks everything before it is saved.
- **Prescription:** prints on A4 or A5 with the doctor's registration number, dosing in English and Hindi, and a QR code that shows whether the paper is genuine, replaced or cancelled.
- **Patient:** private link by WhatsApp, medicines for today, calendar reminders, reports, asking for a visit, family members in one account, sharing with a time limit, and a list of who looked.

## Rules the server enforces

1. A doctor cannot add patients until the owner has checked their registration number.
2. An issued prescription can never be edited. The database refuses. Corrections make a new one.
3. Records are never joined by phone number or name. A patient joins a clinic's record only through that clinic's private link.
4. Another clinic's records open only with the patient's permission, checked against the clock on every read, and every look is shown to the patient. All of this goes through one function, `outsideRecords` in `src/app.js`.
5. If a medicine is prescribed again, the patient sees it once, so nobody takes it twice.
6. The database itself keeps clinics apart (Postgres row-level security). `test/more.test.js` deletes the app's own ownership checks and shows that the database still refuses.
7. Opening a patient's file is written down, and the clinic's admin can read the list.
8. Sign-in codes from a phone app are available to everyone, and a clinic can require them.
9. A number read from a photo is filled in only if two readings agree and it is believable. Otherwise the box stays empty.

## What it does not do

- **It does not check drug interactions, dose limits, pregnancy, or kidney or liver disease.** The allergy check covers a few common families only.
- It is for visits in person, not video or phone consultations.
- Doctor checks are done by hand. There is no link to the medical register. **It is not connected to or certified by ABDM.** An ABHA number can be written down, but it is not checked.
- The FHIR download follows the format's structure but has not been run through the official validator.
- It is on free hosting: Vercel's free plan is for non-commercial use, and the database is in Singapore, not India. Use it for trials with made-up people until that changes.
- The report reader was tried on 10 made-up photos (70 numbers: 62 right, 8 left empty, none wrong). Real, creased or handwritten reports will do worse.
- It sends no SMS or email. Links and reminders open in WhatsApp for a person to send.
- The privacy notice and Hindi wording have not yet been reviewed by a lawyer or a doctor.

## Run it

Needs Node 24.

```
npm ci
npm run dev     # http://localhost:4320, with a database in a local folder
npm test
```

In production it needs `DATABASE_URL` (Postgres), `SETUP_CODE_SHA256` (the SHA-256 of a code you choose) and `DATA_KEY` (32 random bytes in base64). **`DATA_KEY` unlocks the uploaded files. If it is lost, they cannot be opened.** Locally, a key is made for you in `.localkey`.

To run the tests on a real Postgres server, set `TEST_PG`. It creates and wipes databases whose names start with `test_`.

 Open `/start` with that code to make the owner account.

There is no framework. `src/core.js` is the small engine, `src/app.js` the pages and access rules, `src/more.js` reports, bookings and sign-in codes, `src/scope.js` and `migrations/002_protect.sql` the database rules, `src/medicine.js` the dosing words and safety checks.

Font: Figtree (SIL Open Font License). Report reading: Tesseract.js and PDF.js (Apache 2.0).
