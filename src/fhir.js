// One prescription as a FHIR R4 document, laid out like India's ABDM "PrescriptionRecord" (NRCeS guide v6.5.0).
// This prepares the format only. CurieCare is not connected to ABDM.
import { randomUUID } from 'node:crypto';
import { FREQ, FOOD } from './medicine.js';

const PROFILE = (n) => ({ profile: [`https://nrces.in/ndhm/fhir/r4/StructureDefinition/${n}`] });
const TIMES = { '1-0-1': 2, '1-0-0': 1, '0-0-1': 1, '0-1-0': 1, '1-1-1': 3, '1-1-1-1': 4 };
const idType = (code, display) => ({ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code, display }] });

export function prescriptionBundle(r, p, origin) {
  const h = r.head, at = new Date(r.issued_at).toISOString(), entry = [], ref = {}, add = (key, resource, display) => { const id = randomUUID(); ref[key] = { reference: `urn:uuid:${id}`, ...(display && { display }) }; entry.push({ fullUrl: `urn:uuid:${id}`, resource: { ...resource, id } }); return ref[key]; };
  add('patient', { resourceType: 'Patient', meta: PROFILE('Patient'), identifier: [{ type: idType('MR', 'Medical record number'), system: `${origin}/clinic/${r.clinic_id}`, value: String(h.number) }], name: [{ text: h.patient }], gender: h.sex.toLowerCase(), birthDate: p.born, ...(p.phone && { telecom: [{ system: 'phone', value: `+${p.phone}` }] }) }, h.patient);
  add('doctor', { resourceType: 'Practitioner', meta: PROFILE('Practitioner'), identifier: [{ type: idType('MD', 'Medical License number'), assigner: { display: h.council }, value: h.reg_no }], name: [{ text: h.doctor }], qualification: [{ code: { text: h.qualification } }] }, h.doctor);
  add('clinic', { resourceType: 'Organization', meta: PROFILE('Organization'), identifier: [{ system: `${origin}/clinic`, value: r.clinic_id }], name: h.clinic, address: [{ text: h.address }], ...(h.phone && { telecom: [{ system: 'phone', value: `+${h.phone}` }] }) }, h.clinic);
  const reasons = (r.codes ?? []).map((c, i) => add(`dx${i}`, { resourceType: 'Condition', meta: PROFILE('Condition'), clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] }, code: { coding: [{ system: 'http://hl7.org/fhir/sid/icd-10', code: c.code, display: c.text }], text: r.diagnosis || c.text }, subject: ref.patient }));
  if (!reasons.length && r.diagnosis) reasons.push(add('dx', { resourceType: 'Condition', meta: PROFILE('Condition'), clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] }, code: { text: r.diagnosis }, subject: ref.patient }));
  const meds = r.meds.map((m, i) => add(`m${i}`, { resourceType: 'MedicationRequest', meta: PROFILE('MedicationRequest'), status: r.status === 'issued' ? 'active' : 'cancelled', intent: 'order', medicationCodeableConcept: { text: m.name }, subject: ref.patient, authoredOn: r.date, requester: ref.doctor, ...(reasons.length && { reasonReference: reasons }),
    dosageInstruction: [{ text: [m.dose, FREQ[m.freq][0], FOOD[m.food][0], m.days && `for ${m.days} days`, m.note].filter(Boolean).join(', '), ...(m.freq === 'sos' && { asNeededBoolean: true }),
      ...((TIMES[m.freq] || m.freq === 'weekly') && { timing: { repeat: { frequency: TIMES[m.freq] ?? 1, period: 1, periodUnit: m.freq === 'weekly' ? 'wk' : 'd', ...(m.days && { boundsDuration: { value: m.days, unit: 'day', system: 'http://unitsofmeasure.org', code: 'd' } }) } } }) }] }, m.name));
  const type = { coding: [{ system: 'http://snomed.info/sct', code: '440545006', display: 'Prescription record' }], text: 'Prescription record' }, comp = randomUUID();
  entry.unshift({ fullUrl: `urn:uuid:${comp}`, resource: { resourceType: 'Composition', id: comp, meta: PROFILE('PrescriptionRecord'), language: 'en-IN', identifier: { system: `${origin}/v`, value: r.code }, status: r.status === 'issued' ? 'final' : 'entered-in-error', type, subject: ref.patient, date: at, author: [ref.doctor], title: 'Prescription record', custodian: ref.clinic,
    section: [{ title: 'Prescription record', code: type, ...(meds.length ? { entry: meds } : { emptyReason: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/list-empty-reason', code: 'nilknown' }] } }) }] } });
  return { resourceType: 'Bundle', id: randomUUID(), meta: { ...PROFILE('DocumentBundle'), lastUpdated: at }, identifier: { system: `${origin}/v`, value: r.code }, type: 'document', timestamp: at, entry };
}
