# CurieCare demo

**Live:** https://curiecare-demo.vercel.app

A working demo of digital prescriptions where the patient decides who sees their records, which parts, and for how long.

**Status:** demo with fictional patients and doctors. CurieCare began at BITS Pilani in 2025 and is paused. This is a new, small build of its central idea. It is not the original app and has never been used with real patients. Do not enter real health details.

## Try this

1. The doctor has asked to see Asha's records. On Asha's phone, untick "Conditions", choose **1 minute** and press **Allow**.
2. The doctor's screen opens with only what Asha shared.
3. Prescribe amoxicillin. The demo warns about the penicillin allergy and asks for a written reason.
4. Prescribe something else and send it. It appears on the phone, ready to print.
5. Wait for the minute to end, or press **End access now**. The record closes, and the phone shows who looked and when.

## How access works

- Until the patient agrees, the doctor sees only name, age and sex.
- The doctor's screen reads records through one function, `doctorView`, which returns only what was shared.
- Access is checked against the clock on every read, so it ends on time.
- If allergies are not shared, the doctor is told so and no allergy warning can appear.

## What a real version would need

- Access rules enforced on a server. Here they run in the browser, so they show the idea but protect nothing.
- Verified doctors and patients, and a way to act in emergencies.
- Compliance with India's health data rules, and a real drug database. The allergy check here knows two drug families.

## Run it

Needs Node 20.11 or later. There is nothing to install.

```bash
npm run dev    # http://localhost:4320
npm test
```

## How it was made

Built with AI assistance (Claude), which wrote the code.
