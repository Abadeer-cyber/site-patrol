'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const core = readFileSync(__dirname + '/index.html', 'utf8').match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const scope = vm.createContext({structuredClone});
const P = vm.runInContext(core + '\nSP', scope);

const started = '2026-01-01T14:59:58.000Z';
const create = () => P.newSession('C', [3, 1], '2026-01-01', 'journal', started, 'test-journal');
const events = [
  'S 2026-01-01T23:59:59.000+09:00',
  'P 2026-01-02T00:00:00.000+09:00',
  'R 2026-01-02T00:00:01.000+09:00',
  'U 2026-01-02T00:00:02.000+09:00',
  'S 2026-01-02T00:01:00.000+09:00',
  'S 2026-01-02T00:02:00.000+09:00',
];
const parse = lines => P.parseJournal([P.journalTemplate(create()), ...lines].join('\r\n'));
const s = create();
assert.equal(P.applyJournal(s,[parse(events.slice(0,2))]),2);
assert.equal(s.status,'paused');
assert.equal(P.count(s),1);
assert.throws(()=>P.output(s),/未打刻/);
assert.throws(()=>P.applyJournal(s,[parse(events.slice(0,1))]),/古い/);
assert.throws(()=>P.applyJournal(s,[parse([events[0],events[4]])]),/分岐/);
assert.equal(P.applyJournal(s,[parse(events),parse(events.slice(0,2))]),4);
assert.equal(P.applyJournal(s,[parse(events)]),0);
assert.equal(s.status,'active');
assert.equal(P.output(s),'0:01\n0:02');
assert.equal(s.audit[3].action,'clear');
assert.equal(s.audit[3].point,3);
const backup = P.empty();
backup.sessions.push(s);
backup.activeId=s.id;
P.validateState(JSON.parse(JSON.stringify(backup)));
P.finish(s);
backup.activeId=null;
P.change(s,0,'2026-01-01T15:00:59.000Z','試験修正');
assert.equal(P.output(s),'0:00\n0:02');
P.validateState(JSON.parse(JSON.stringify(backup)));
assert.throws(()=>P.applyJournal(s,[parse(events)]),/取り込み可能/);
console.log('PASS free order, midnight, pause/resume/undo, completed correction, backup and exact output');

const fresh=create();
for(const [lines,pattern] of [
  [[events[0],'S 2026-01-02T00:00:00.000+09:00'],/2秒/],
  [[events[0],events[1],events[4]],/中断/],
  [[events[3]],/取り消せる/],
  [[events[4],events[0]],/逆転/],
  [[events[4],events[5],'S 2026-01-02T00:03:00.000+09:00'],/完了後/],
]) {
  assert.throws(()=>P.applyJournal(fresh,[parse(lines)]),pattern);
  assert.equal(fresh.journal.length,0);
  assert.equal(P.count(fresh),0);
}
const other=P.parseJournal(P.journalTemplate(create()).replace('test-journal','test-unrelated'));
assert.throws(()=>P.applyJournal(fresh,[other]),/別の/);
assert.throws(()=>P.applyJournal(fresh,[parse(events),parse([events[0],events[4]])]),/分岐/);
assert.equal(fresh.journal.length,0);
console.log('PASS rejects duplicate, pause violations, clock rollback, overflow, other session and fork without partial import');

// A v2 state line is a hint for Shortcuts. The importer checks it against the
// entire log, including the last stamp even when that stamp was undone.
const quick = create();
const quickHeader = P.journalTemplate(quick,true);
assert.match(quickHeader,/^SITE-PATROL\/JOURNAL\/2\n/);
assert.match(quickHeader,/\nSTATE 0 0 -$/);
const snapshot = (lines,state) => P.parseJournal([
  quickHeader.replace(/\nSTATE 0 0 -$/,''),
  ...lines,state,
].join('\n'));
assert.equal(P.applyJournal(quick,[P.parseJournal(quickHeader)]),0);
assert.throws(()=>snapshot(events.slice(0,4),'STATE 0 0 -'),/一致しません/);
assert.throws(()=>snapshot(events.slice(0,2),'STATE 1 0 2026-01-01T23:59:59.000+09:00'),/一致しません/);
assert.throws(()=>snapshot(events,'STATE 1 0 2026-01-02T00:02:00.000+09:00'),/一致しません/);
assert.equal(P.applyJournal(quick,[parse(events.slice(0,4))]),4);
assert.equal(P.applyJournal(quick,[snapshot(events,'STATE 2 0 2026-01-02T00:02:00.000+09:00')]),2);
assert.equal(P.output(quick),'0:01\n0:02');
console.log('PASS compact state v2, forged states, and v1/v2 continuation');
