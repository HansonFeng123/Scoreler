import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { tsImport } from 'tsx/esm/api';
import { setupSchoolSync, classLinks, manageBacCardDeadline, calendarTask } from './school-sync.js';

const { StudentStore } = await tsImport('../apps/inno-agent/src/scoreler/store.ts', import.meta.url);
const {runDueTasks,scheduleHourlySync,cancelTask}=await tsImport('../apps/inno-agent/src/scoreler/personal-tasks.ts',import.meta.url);
const origin = 'https://example.managebac.cn';
const course = '/student/classes/101/';
const tasks = course + 'core_tasks';
const ia = course + 'internal-assignments';
const files = course + 'files';
const settings = { classes: [{ name: 'Science', url: origin + course }],
  model: { provider: 'test', modelId: 'test-local' } };
const card = (path, title, date, time, status = 'Pending', extra = '') =>
  `<article><div>${date}</div> <section><a href="${path}">${title}</a>
    <div>${status}</div> <span>${time}</span> ${extra}</section></article>`;

// Run the actual injected page script, sync loop, on-disk snapshots and SQLite calendar.
// No network requests, account cookies, user files or model tokens are needed.
async function fixture(t, useClock = false) {
  const home = await mkdtemp(join(tmpdir(), 'scoreler-sync-'));
  const db = new StudentStore(join(home, 'data'));
  const pages = new Map(), downloads = new Map(), visits = [], requests = [], calls = [];
  const sender = {};
  let handle, stop;
  const portal = {
    setPermissionRequestHandler() {}, setPermissionCheckHandler() {},
    async fetch(url, options) {
      const path = new URL(url).pathname;
      requests.push([path, options.headers, options]);
      const file = downloads.get(path);
      if (!file) return new Response(null, { status: 404 });
      if (file.etag && options.headers['If-None-Match'] === file.etag) return new Response(null, { status: 304 });
      return new Response(file.data, { headers: { 'content-type': file.type || 'application/pdf', etag: file.etag } });
    },
  };
  class BrowserWindow {
    webContents = {
      setWindowOpenHandler() {}, on() {}, getURL: () => this.url,
      executeJavaScript: async script => {
        const dom = new JSDOM(this.html, { url: this.url, runScripts: 'outside-only' });
        const { window } = dom;
        // jsdom does not implement layout or innerText.
        Object.defineProperty(window.HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
        window.HTMLElement.prototype.getClientRects = function () { return this.hidden ? [] : [{}]; }
        window.setTimeout = fn => { if (this.late) { window.document.body.insertAdjacentHTML('beforeend', this.late); this.late = ''; } fn(); };
        try { return await window.eval(script); } finally { window.close(); }
      },
    };
    async loadURL(url) {
      this.url = url;
      const path = new URL(url).pathname;
      visits.push(path);
      const page = pages.get(path);
      if (page instanceof Error) throw page;
      this.html = '<main><a href="' + course + '">Overview</a> ' + (page?.initial ?? page ?? '') + '</main>';
      this.late = page?.late;
    }
    isDestroyed() { return false; }
    destroy() {}
  }
  if (useClock) t.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:Date.UTC(2030,11,10)});
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const route = url.split('/api/student/')[1];
    const data = JSON.parse(options.body);
    calls.push({ route, data });
    if (route === 'school/update') {
      if (data.event) db.saveEvent(data.event, 'school-'+data.id);
      return Response.json({ok:true});
    }
    if (route === 'school/classify') return Response.json({ kind: 'exam' });
    if (route === 'folders/authorize') return Response.json({ ok: true });
    throw Error('Unexpected endpoint');
  });
  const restart = () => {
    stop?.();
    stop = setupSchoolSync({ home, getPort: () => 1234, getWindow: () => ({ webContents: sender }),
      desktopToken: 'test', session: { fromPartition: () => portal }, BrowserWindow,
      ipcMain: { handle(_channel, callback) { handle = callback; } } });
  };
  t.after(async () => { stop(); db.close(); await rm(home, { recursive: true, force: true }); });
  restart();
  const invoke = (action, value) => handle({ sender, senderFrame: { url: 'http://127.0.0.1:1234/' } }, action, value);
  await invoke('save', settings);
  const sync = async () => {
    const result = await invoke('sync');
    assert.equal(result.error, '');
    return result.last;
  };
  return { pages, downloads, requests, visits, invoke, sync, restart, home, agentSync:()=>stop.syncNow(),
    db, activate:()=>runDueTasks(db,{syncSchool:()=>stop.syncNow()}),
    events: () => db.list('events'), sent: route => calls.filter(call => call.route === route).map(call => call.data),
  };
}

test('agent sync runs notice new work, rescheduling, submission and restarts without duplicate events or AI calls', async t => {
  const f = await fixture(t);
  const path = tasks + '/501';
  const update = (day, time, status) => f.pages.set(tasks, 'December 2030 ' +
    card(path, 'Report', day, time, status));
  await f.sync();
  assert.equal(f.events().length, 0);
  assert.equal(f.sent('school/update').length, 0);
  update('DEC 31', 'Tuesday at 2:10 PM', 'Not Submitted');
  await f.sync();
  assert.equal(f.events().length, 1);
  const [event] = f.events();
  assert.equal(event.start, '2030-12-31T06:10:00.000Z');
  assert.equal(event.completed, false);
  assert.equal(event.kind, 'exam');
  assert.equal(event.subject, 'Science');
  f.restart();
  await f.sync();
  assert.equal(f.sent('school/classify').length, 1);
  assert.equal(f.sent('school/update').length, 1);
  update('JAN 2', 'Thursday at 12:05 AM', 'Submitted');
  await f.sync();
  assert.deepEqual(f.events(), [{ ...event, completed: true, start: '2031-01-01T16:05:00.000Z', end: '2031-01-01T16:06:00.000Z' }]);
  assert.equal(f.sent('school/update').length, 2);
  assert.equal(f.sent('school/history').length,0);
  assert.equal(f.sent('school/update')[0].snapshot.title,'Report');
  await f.invoke('save', settings);
  await f.sync();
  assert.equal(f.sent('school/update').length, 2);
});

test('IA cards skip submission, discussion and feedback controls and can recover an unknown deadline', async t => {
  const f = await fixture(t);
  const path = ia + '/22';
  const actions = ['Feedback Studio', 'View All Discussions', 'Upload Submission', 'Submit Coursework']
    .map((name, i) => `<a href="${path}/action/${i}">${name}</a>`).join('');
  f.pages.set(ia, card(path, 'Lab', '', '', 'Investigation', actions));
  assert.equal((await f.sync()).missingDue, 1);
  assert.equal(f.events().length, 0);
  assert.equal(f.sent('school/classify').length, 0);
  assert.ok(!f.visits.some(url => url.includes('/action/')));
  f.pages.set(path, '<div data-due-at="2031-02-12T11:00:00+08:00"></div><p class="task-description">New instructions</p>');
  assert.equal((await f.sync()).missingDue, 0);
  assert.equal(f.events()[0].start, '2031-02-12T03:00:00.000Z');
  assert.equal(f.sent('school/classify')[0].category, 'Investigation');
  assert.equal((await f.sync()).tasks, 0);
});

test('unsupported IA tab and late-loaded task cards do not block a rules-only calendar import', async t => {
  const f = await fixture(t);
  await f.invoke('save', { ...settings, model: undefined });
  f.pages.set(ia, Error('Tab unavailable'));
  f.pages.set(tasks, { initial: 'December 2030 ', late: card(tasks + '/12', 'Final exam', 'DEC 31',
    'Tuesday at 12:00 PM', 'Pending', '<time datetime="2030-12-31">Date</time>') });
  assert.equal((await f.sync()).tasks, 1);
  assert.equal(f.events()[0].start, '2030-12-31T04:00:00.000Z');
  assert.equal(f.sent('school/classify').length, 0);
});

test('new, unchanged, duplicate and replaced files in nested class folders', async t => {
  const f = await fixture(t);
  f.pages.set(files, `<a href="${files}/slides">Slides</a>`);
  const folder = join(f.home, 'school-sync', 'files', 'example.managebac.cn', 'Science');
  const link = id => `<a href="/downloads/${id}">Week1.pdf</a>`;
  f.pages.set(files + '/slides', link(1));
  f.downloads.set('/downloads/1', { data: 'first', etag: '"v1"' });
  assert.equal((await f.sync()).files, 1);
  const [name] = await readdir(folder);
  assert.equal(await readFile(join(folder, name), 'utf8'), 'first');
  f.restart();
  f.pages.set(files + '/slides', link(1) + link(2) + '<a href="https://other.example/unsafe.pdf">unsafe.pdf</a>');
  f.downloads.set('/downloads/2', { data: 'first', etag: '"same"' });
  assert.equal((await f.sync()).files, 0);
  assert.equal(f.requests[1][1]['If-None-Match'], '"v1"');
  assert.equal(f.requests.length, 3);
  assert.equal(f.sent('school/update').length,1);
  assert.deepEqual(await readdir(folder),[name]);
  f.downloads.set('/downloads/1', { data: 'second', etag: '"v2"' });
  assert.equal((await f.sync()).files, 1);
  assert.deepEqual(await readdir(folder), [name]);
  assert.equal(await readFile(join(folder, name), 'utf8'), 'second');
  assert.equal(f.sent('school/classify').length, 0);
});

test('expired login reports an error, then retries after sign-in without duplicate writes', async t => {
  const f = await fixture(t);
  f.pages.set(ia, '<input type="password">');
  assert.match((await f.invoke('sync')).error, /sign-in required/);
  assert.equal(f.sent('school/history').length, 0);
  f.pages.set(ia, '<article data-due-at="2031-06-03T09:00:00Z"><a href="' + ia + '/3">Test</a></article>');
  const [manual,agent]=await Promise.all([f.sync(), f.agentSync()]);
  assert.deepEqual({...agent,failures:[]},manual);
  assert.equal(agent.tasks,1);
  assert.equal(f.events().length, 1);
  assert.equal(f.sent('school/update').length, 1);
});

test('badge dates require the right weekday and host, accept leap day, reject impossible dates', () => {
  const parse = (text, host = 'example.managebac.cn') => manageBacCardDeadline(text, '', host, Date.UTC(2028, 1, 10));
  assert.equal(parse('FEB\n29 Tuesday at 12:00 AM'), '2028-02-28T16:00:00.000Z');
  assert.equal(parse('FEB 29 Wednesday at 12:00 AM'), undefined);
  assert.equal(parse('FEB 29 Tuesday at 12:00 AM', 'other.example'), undefined);
  assert.equal(parse('FEB 29 Tuesday at 12:00 AM', 'example.managebac.cn.other.example'), undefined);
  assert.equal(parse('FEB 29 Tuesday at 12:00 AM MAR 01'), undefined);
  assert.equal(calendarTask({ title: 'Lab', due: '2030-02-30T11:00:00Z' }, 'Science'), undefined);
  assert.deepEqual(classLinks(origin + tasks).pages, [ia, tasks, files].map(path => origin + path));
});

test('ManageBac storage downloads larger PDFs, omits cookies, ignores rotating signatures and rejects lookalike hosts', async t => {
  const f = await fixture(t);
  const storage = 'https://managebac-cn-prod.s3.cn-north-1.amazonaws.com.cn';
  const path = '/uploads/class/1/report.pdf';
  const link = (origin, signature) => `<a href="${origin}${path}?X-Amz-Signature=${signature}">Report.pdf</a>`;
  f.pages.set(files, link(storage, 'signature-one') + link(storage + '.invalid', 'bad') +
    `<a href="${storage}/untrusted.pdf?X-Amz-Signature=x">untrusted.pdf</a>`);
  f.downloads.set(path, { data: Buffer.alloc(20 * 1024 * 1024, 65), etag: '"first"' });
  assert.equal((await f.sync()).files, 1);
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0][2].credentials, 'omit');
  assert.equal(f.requests[0][2].redirect, 'manual');
  f.pages.set(files, link(storage, 'signature-two'));
  assert.equal((await f.sync()).files, 0);
  assert.equal(f.requests[1][1]['If-None-Match'], '"first"');
  f.downloads.set(path, { data: 'revision', etag: '"second"' });
  assert.equal((await f.sync()).files, 1);
  const folder = join(f.home, 'school-sync', 'files', 'example.managebac.cn', 'Science');
  const names = await readdir(folder);
  assert.equal(names.length, 1);
  assert.equal(await readFile(join(folder, names[0]), 'utf8'), 'revision');
  assert.doesNotMatch(await readFile(join(f.home, 'school-sync', 'state.json'), 'utf8'), /signature-/);
  assert.doesNotMatch(JSON.stringify(f.sent('school/update')), /signature-/);
});

test('failed downloads are reported, leave valid files intact and retry on the next run', async t => {
  const f = await fixture(t);
  f.pages.set(files, '<a href="/docs/1">A.pdf</a> <a href="/docs/2">B.pdf</a>');
  f.downloads.set('/docs/1', { data: '<html>expired</html>', type: 'text/html' });
  f.downloads.set('/docs/2', { data: 'valid' });
  const first = await f.sync();
  assert.equal(first.failedFiles, 1);
  assert.equal(first.failures[0].name,'A.pdf');
  assert.equal(f.sent('school/update').length,1);
  assert.equal(first.files, 1);
  f.downloads.set('/docs/1', { data: 'recovered' });
  const next = await f.sync();
  assert.equal(next.failedFiles, 0);
  assert.equal(next.files, 1);
  assert.equal(f.sent('school/classify').length, 0);
});


test('Office Open XML documents are accepted while XML error pages are rejected', async t => {
  const f = await fixture(t);
  const types = { pptx: 'presentationml.presentation', docx: 'wordprocessingml.document', xlsx: 'spreadsheetml.sheet' };
  const links = Object.entries(types).map(([ext, subtype]) => {
    f.downloads.set('/docs/' + ext, { data: 'PK-test-' + ext, type: 'application/vnd.openxmlformats-officedocument.' + subtype });
    return `<a href="/docs/${ext}">Notes.${ext}</a>`;
  });
  f.downloads.set('/docs/error', { data: '<Error>expired</Error>', type: 'application/xml; charset=utf-8' });
  f.pages.set(files, links.join(' ') + ' <a href="/docs/error">Error.pdf</a>');
  const last = await f.sync();
  assert.equal(last.files, 3);
  assert.equal(last.failedFiles, 1);
});


test('only a scheduled Personal Agent task runs hourly, importing new IA and files exactly once', async t => {
  const f = await fixture(t, true);
  const advance = async ms => {
    t.mock.timers.tick(ms);
    await f.activate();
    const status = await f.invoke('status');
    assert.equal(status.error,'');
    return status.last;
  };
  t.mock.timers.tick(3600000);
  await f.activate();
  assert.equal(f.visits.length,0);
  const task=scheduleHourlySync(f.db);
  assert.equal((await advance(0)).files,0);
  f.pages.set(ia,card(ia+'/22','Investigation','','','Investigation'));
  f.pages.set(ia+'/22','<div data-due-at="2030-12-31T14:10:00+08:00"></div>');
  f.pages.set(files,'<a href="/downloads/1">Review.pdf</a>');
  f.downloads.set('/downloads/1',{data:'lesson',etag:'"v1"'});
  await advance(3599999);
  assert.equal(f.events().length,0);
  const next = await advance(1);
  assert.equal(next.tasks,1);
  assert.equal(next.files,1);
  assert.equal(f.events().length,1);
  f.pages.set(files,f.pages.get(files)+'<a href="/downloads/2">Review.pdf</a>');
  f.downloads.set('/downloads/2',{data:'lesson'});
  const repeat = await advance(3600000);
  assert.equal(repeat.tasks+repeat.files,0);
  const visits=f.visits.length;
  cancelTask(f.db,task.id);
  await advance(3600000);
  assert.equal(f.visits.length,visits);
  assert.equal(f.sent('school/update').length,2);
  assert.equal(f.sent('school/classify').length,1);
  assert.equal(f.sent('school/history').length,0);
});
