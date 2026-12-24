import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionMinutes,lastCompletedNYSESession} from '../lib/nyse-session-calendar.mjs';

const et=s=>new Date(s);
test('Dec 23 2026 after full close uses Dec 23',()=>{
 assert.equal(lastCompletedNYSESession(et('2026-12-24T02:08:00Z')),'2026-12-23');
});
test('Dec 24 half-day counts as completed after 1:15 p.m. ET, not before',()=>{
 assert.equal(sessionMinutes('2026-12-24'),210);
 assert.equal(lastCompletedNYSESession(et('2026-12-24T18:10:00Z')),'2026-12-23');
 assert.equal(lastCompletedNYSESession(et('2026-12-24T18:16:00Z')),'2026-12-24');
});
test('Christmas Day and holiday weekend do not produce nonexistent sessions',()=>{
 assert.equal(sessionMinutes('2026-12-25'),0);
 assert.equal(lastCompletedNYSESession(et('2026-12-25T21:00:00Z')),'2026-12-24');
 assert.equal(lastCompletedNYSESession(et('2026-12-27T21:00:00Z')),'2026-12-24');
 assert.equal(lastCompletedNYSESession(et('2026-12-28T12:00:00Z')),'2026-12-24');
 assert.equal(lastCompletedNYSESession(et('2026-12-28T21:20:00Z')),'2026-12-28');
});
test('New Year and regular closures are skipped',()=>{
 assert.equal(sessionMinutes('2027-01-01'),0);
 assert.equal(lastCompletedNYSESession(et('2027-01-01T21:00:00Z')),'2026-12-31');
 assert.equal(sessionMinutes('2026-11-26'),0);
 assert.equal(sessionMinutes('2026-11-27'),210);
});
test('validates dates and weekends',()=>{
 assert.equal(sessionMinutes('2026-02-31'),0);
 assert.equal(sessionMinutes('not-a-date'),0);
 assert.equal(sessionMinutes('2026-12-26'),0);
});
