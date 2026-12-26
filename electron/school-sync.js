import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const fileLimit = 64 * 1024 * 1024;
const manageBacStorage = 'https://managebac-cn-prod.s3.cn-north-1.amazonaws.com.cn';
const fileExtension = /\.(pdf|docx?|pptx?|xlsx?|csv|txt|md|png|jpe?g|webp|zip)$/i;

export function schoolUrl(value) {
  const url = new URL(value);
  if(process.env.SCORELER_PREVIEW==='1' && url.hostname==='localhost')url.hostname='127.0.0.1';
  const localPreview = process.env.SCORELER_PREVIEW==='1' && process.env.SCORELER_SCHOOL_FIXTURE===url.origin && url.hostname==='127.0.0.1';
  if ((!localPreview && url.protocol !== 'https:') || url.username || url.password) throw Error('Enter an HTTPS school link.');
  url.hash = '';
  return url;
}

export function classLinks(value) {
  const url = schoolUrl(value);
  if(url.origin===process.env.SCORELER_SCHOOL_FIXTURE && /^\/\d+\/?$/.test(url.pathname))url.pathname='/student/classes'+url.pathname;
  const match = url.pathname.match(/^\/student\/classes\/(\d+)(?:\/(?:internal-assignments|core_tasks|files))?\/?$/);
  if (!match) throw Error('Enter a ManageBac class link.');
  const base = url.origin + '/student/classes/' + match[1];
  return { url: base + '/', pages: ['internal-assignments', 'core_tasks', 'files'].map(tab => base + '/' + tab) };
}

export function explicitDeadline(text) {
  const candidates = new Set();
  const pattern = /(?:\bdue(?:\s+(?:date|time|on|by|at))?|\bdeadline|截止(?:时间|日期)?)\s*[:：]?\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2})(?:[T ,]+)(\d{1,2}:\d{2}(?::\d{2})?)\s*(Z|(?:UTC|GMT)\s*[+-]\d{1,2}(?::?\d{2})?|[+-]\d{2}:?\d{2})\b/gi;
  for (const match of String(text || '').matchAll(pattern)) {
    const [year,month,day] = match[1].split(/[-/]/).map(Number);
    const [hours,minutes,seconds=0] = match[2].split(':').map(Number);
    const date = new Date(Date.UTC(year,month-1,day));
    if (date.getUTCMonth() !== month-1 || date.getUTCDate() !== day || hours>23 || minutes>59 || seconds>59) continue;
    const zone = match[3].replace(/^(UTC|GMT)\s*/i,'');
    const offset = zone.match(/^([+-])(\d{1,2})(?::?(\d{2}))?$/);
    if (!offset && zone.toUpperCase() !== 'Z') continue;
    if (offset && (Number(offset[2])>23 || Number(offset[3]||0)>59)) continue;
    const delta = offset ? (Number(offset[2])*60+Number(offset[3]||0))*(offset[1]==='-'?-1:1) : 0;
    candidates.add(new Date(Date.UTC(year,month-1,day,hours,minutes-delta,seconds)).toISOString());
  }
  return candidates.size===1 ? [...candidates][0] : undefined;
}

export function manageBacCardDeadline(text, pageText, host, now = Date.now()) {
  if (!/^[a-z0-9-]+\.managebac\.cn$/i.test(host)) return;
  const months = 'January February March April May June July August September October November December'.split(' ');
  const weekdays = 'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ');
  const calendar = [...new Set((pageText.match(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b/g) || []))];
  const today = new Date(now + 8 * 3600000);
  const [anchorMonth, anchorYear] = calendar.length === 1 ? calendar[0].split(/\s+/) : [months[today.getUTCMonth()], today.getUTCFullYear()];
  const badges = [...text.matchAll(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[\s\u00a0]*(\d{1,2})\b/gi)];
  const times = [...text.matchAll(/\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM)\b/gi)];
  if (badges.length !== 1 || times.length !== 1) return;
  const month = months.findIndex(item => item.slice(0,3).toUpperCase() === badges[0][1].toUpperCase());
  const day = Number(badges[0][2]), hour = Number(times[0][2]), minute = Number(times[0][3]);
  if (day<1 || hour<1 || hour>12 || minute>59) return;
  const reference = Date.UTC(Number(anchorYear), months.indexOf(anchorMonth), 15);
  const hours = hour % 12 + (times[0][4].toUpperCase() === 'PM' ? 12 : 0);
  const candidates = [Number(anchorYear)-1, Number(anchorYear), Number(anchorYear)+1].filter(year => {
    const local = new Date(Date.UTC(year,month,day));
    return local.getUTCMonth()===month && weekdays[local.getUTCDay()].toLowerCase()===times[0][1].toLowerCase()
      && Math.abs(local.getTime()-reference)<=183*86400000;
  });
  if (candidates.length!==1) return;
  return new Date(Date.UTC(candidates[0],month,day,hours-8,minute)).toISOString();
}

function validDeadline(value) {
  const match = /^(\d{4})-(\d\d)-(\d\d)T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/i.exec(value || '');
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return date.getUTCMonth() === +match[2] - 1 && date.getUTCDate() === +match[3];
}

function readPage() {
  const dueAttribute = node => node?.getAttribute('data-due-at') || node?.getAttribute('data-due-date') || node?.getAttribute('datetime');
  const dueSelector = '[data-due-at], [data-due-date], time[datetime][aria-label*="due" i]';
  const pageText = document.body.innerText;
  const visible = element => element.getClientRects().length > 0;
  const links = [...document.querySelectorAll('a[href]')].filter(visible).slice(0, 1500).map(link => {
    const row = link.closest('tr, li, article, [data-task-id], .task-card, .task-row') || link.parentElement;
    const date = row.matches(dueSelector) ? row : row.querySelector(dueSelector);
    const times = row.querySelectorAll('time[datetime]');
    let cardDue;
    let cardText;
    let parent=link.parentElement;
    for(let depth=0;parent&&depth<12;depth++,parent=parent.parentElement){
      const text=parent.innerText || '';
      if(text.length>3000)break;
      if (parent.querySelectorAll('article, tr, [data-task-id], .task-card, .task-row').length > 1) break;
      cardDue=manageBacCardDeadline(text,pageText,location.hostname);
      if(cardDue){cardText=text;break;}
      if (parent === row && row.matches('tr, article, [data-task-id], .task-card, .task-row')) break;
    }
    return {
      url: link.href, title: (link.innerText || link.getAttribute('download') || '').trim().slice(0, 200),
      due: [dueAttribute(date), explicitDeadline(row.innerText), cardDue,
        times.length === 1 ? dueAttribute(times[0]) : undefined].find(validDeadline),
      context: (cardText || row.innerText || '').slice(0, 1400),
    };
  });
  const main = document.querySelector('main,[role=main]') || document.body;
  const deadline = main.querySelector(dueSelector);
  return { links, title: (main.querySelector('h1')?.innerText || document.title).slice(0, 120),
    signIn: [...document.querySelectorAll('input[type=password]')].some(visible),
    due: [dueAttribute(deadline), explicitDeadline(main.innerText)].find(validDeadline),
    description: main.querySelector('[data-task-description], .task-description')?.innerText.slice(0, 12000) || '' };
}

export function calendarTask(item, subject) {
  // Only use portal timestamps that include a timezone and time of day.
  if (!validDeadline(item.due) || !item.title) return;
  const time = Date.parse(item.due);
  const kind = /\b(exam|midterm|final exam)\b|考试/i.test(item.title + ' ' + item.context) ? 'exam' : 'assignment';
  return { title: item.title, subject, kind, completed: /\bSubmitted\b/i.test(item.context || '') && !/\bNot Submitted\b/i.test(item.context || ''), start: new Date(time).toISOString(),
    end: new Date(time + 60000).toISOString() };
}

const keyFor = value => createHash('sha256').update(value).digest('hex');
const safeName = value => value.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[. ]+|[. ]+$/g, '').slice(0, 120) || 'School';
const isTask = url => /\/(?:tasks?|core_tasks|assignments?|internal[-_](?:assessments?|assignments?)|ia)\/\d+(?:\/|$)/i.test(url.pathname);
const isPortalPage = (url, title) => /\/(?:classes|tasks|ia|internal[-_]assessments|files)(?:\/|$)/i.test(url.pathname) ||
  /^(Classes|Tasks(?: & Deadlines)?|IA|Internal Assessments|Files|班级|任务|文件)$/i.test(title);

async function downloadFile(portalSession, url, external, old) {
  const response = await portalSession.fetch(url.href, {
    credentials: external ? 'omit' : 'include', redirect: 'manual', cache: 'no-store',
    signal: AbortSignal.timeout(90000), headers: old?.etag ? { 'If-None-Match': old.etag } : {},
  });
  if (response.status === 304 && old) return;
  if (response.status !== 200 || !response.body || /(?:\/|\+)(?:html|xml|json)(?:\s*;|$)/i.test(response.headers.get('content-type') || '')
    || Number(response.headers.get('content-length')) > fileLimit) {
    await response.body?.cancel();
    throw Error(Number(response.headers.get('content-length')) > fileLimit ? 'over 64 MiB' : 'HTTP ' + response.status);
  }
  const chunks = [];
  let bytes = 0;
  for await (const part of response.body) {
    bytes += part.byteLength;
    if (bytes > fileLimit) throw Error('over 64 MiB');
    chunks.push(Buffer.from(part));
  }
  if (!bytes) throw Error('Empty response');
  const data = Buffer.concat(chunks);
  if (/^\s*<(?:!doctype html|html\b)/i.test(data.toString('utf8',0,256))) throw Error('Unexpected HTML');
  return { data, etag: response.headers.get('etag') };
}

export function setupSchoolSync({ home, getWindow, getPort, desktopToken, BrowserWindow, ipcMain, session }) {
  const directory = join(home, 'school-sync');
  const config = join(directory, 'state.json');
  const partition = 'persist:scoreler-school-' + keyFor(home).slice(0, 16);
  const portalSession = session.fromPartition(partition);
  portalSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  portalSession.setPermissionCheckHandler(() => false);
  let signIn, running, lastError = '', stopped = false;
  const load = async () => {
    try { return JSON.parse(await readFile(config, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return { url: '', items: {} }; throw error; }
  };
  async function save(state) {
    await mkdir(directory, { recursive: true });
    await writeFile(config + '.tmp', JSON.stringify(state));
    // Windows can briefly lock the destination while the settings panel reads it.
    for (let attempt=0; ; attempt++) {
      try { await rename(config + '.tmp', config); break; }
      catch (error) {
        if (attempt>=4 || !['EPERM','EBUSY','EACCES'].includes(error.code)) throw error;
        await new Promise(resolve=>setTimeout(resolve,25*(attempt+1)));
      }
    }
  }
  const view = show => new BrowserWindow({ show, title: 'Scoreler School Sync',
    webPreferences: { partition, contextIsolation: true, sandbox: true, nodeIntegration: false } });
  const local = async (route, payload) => {
    const response = await fetch('http://127.0.0.1:' + getPort() + '/api/student/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-scoreler-desktop-token': desktopToken },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(route.startsWith('school/') ? 95000 : 30000),
    });
    if (!response.ok) throw Error('Scoreler could not save a school item.');
    return response.json();
  };

  async function pageData(contents, address, detail) {
    // A class navigation link can render long before the assignment cards.
    const tab = new URL(address).pathname.split('/').pop();
    return contents.executeJavaScript(`(async()=>{
      const explicitDeadline=${explicitDeadline.toString()};
      const manageBacCardDeadline=${manageBacCardDeadline.toString()};
      const validDeadline=${validDeadline.toString()};
      const isTask=${isTask.toString()};
      const read=${readPage.toString()};
      const tab=${JSON.stringify(tab)};
      for(let attempt=0;attempt<12;attempt++){
        const data=read();
        if(data.signIn) return data;
        if(${!!detail}){
          if(data.due || data.description || attempt >= 1) return data;
        } else if(tab==='core_tasks'||tab==='internal-assignments'){
          if(data.links.some(link=>isTask(new URL(link.url)))) return data;
        } else if(tab==='files'){
          if(data.links.some(link=>${fileExtension}.test(link.title) || new URL(link.url).pathname.includes('/files/'))) return data;
        } else if(data.links.length) return data;
        await new Promise(resolve=>setTimeout(resolve,500));
      }
      return read();
    })()`);
  }

  async function run() {
    const state = await load();
    if (!state.url) throw Error('Save your school link first.');
    const portal = schoolUrl(state.url);
    const window = view(false);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-redirect', (event, url) => {
      if (new URL(url).origin !== portal.origin) event.preventDefault();
    });
    const activeUrl = signIn && !signIn.isDestroyed() ? signIn.webContents.getURL() : '';
    const liveAddress = activeUrl && new URL(activeUrl).origin === portal.origin ? activeUrl : '';
    const classNames = new Map((state.classes || []).flatMap(entry => classLinks(entry.url).pages.map(url => [url, entry.name])));
    const pages = classNames.size ? [...classNames.keys()] : [...new Set([liveAddress || portal.href, portal.href])];
    const visited = new Set(), seenItems = new Set(), taskDetails = new Map();
    const failures = [];
    let tasks = 0, files = 0, failedFiles = 0, missingDue = 0, sections = 0, modelFailures = 0;
    async function saveTask(id, item, subject) {
      const event = calendarTask(item, subject);
      const snapshot = { title: item.title, due: item.due, subject, description: item.description, completed:event?.completed,
        category: /investigation/i.test(item.context) ? 'Investigation' : /summative/i.test(item.context) ? 'Summative' : /formative/i.test(item.context) ? 'Formative' : event?.kind };
      const digest = keyFor(JSON.stringify(snapshot));
      if (!event) missingDue++;
      if (state.items[id]?.digest === digest) return;
      if (event && state.model) {
        try {
          const {kind}=await local('school/classify',{...state.model,title:snapshot.title,subject,category:snapshot.category});
          if (kind==='exam'||kind==='assignment') event.kind=kind;
          else modelFailures++;
        } catch { modelFailures++; }
      }
      const folder = join(directory, 'assignments', portal.hostname, safeName(subject));
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, id + '.json.tmp'), JSON.stringify(snapshot, null, 2));
      await rename(join(folder, id + '.json.tmp'), join(folder, id + '.json'));
      await local('school/update', {id, type:'assignment', snapshot, event});
      state.items[id] = { digest };
      await save(state);
      tasks++;
    }
    try {
      while (pages.length && visited.size < 240 && !stopped) {
        const address = pages.shift();
        if (visited.has(address)) continue;
        visited.add(address);
        const useLivePage = address === liveAddress && signIn && !signIn.isDestroyed() && signIn.webContents.getURL() === address;
        const contents = useLivePage ? signIn.webContents : window.webContents;
        const timer = setTimeout(() => { if (!useLivePage && !contents.isDestroyed()) contents.stop(); }, 25000);
        try { if (!useLivePage) await window.loadURL(address); }
        catch (error) {
          if (!sections && !pages.length) throw Error('Could not open the school portal. Sign in and try again.');
          continue;
        } finally { clearTimeout(timer); }
        const page = await pageData(contents, address, taskDetails.has(address));
        if (page.signIn || /\/(?:login|sign_in|signin)(?:\/|$)/i.test(new URL(contents.getURL()).pathname)) {
          throw Error('School sign-in required. Open the school portal and sign in.');
        }
        const subject = classNames.get(address) || taskDetails.get(address)?.subject || safeName(page.title);
        if (classNames.has(address)) sections++;
        const requestedTask = taskDetails.get(address);
        if (requestedTask) {
          sections++;
          const { id, item, subject: taskSubject } = requestedTask;
          await saveTask(id, { ...item, due: calendarTask(item, taskSubject) ? item.due : page.due || item.due, description: page.description }, taskSubject);
        }
        for (const item of page.links) {
          const url = new URL(item.url, address);
          if (url.username || url.password) continue;
          url.hash = '';
          const filename = item.title || url.pathname.split('/').pop();
          const isFile = fileExtension.test(filename) || fileExtension.test(url.pathname);
          const external = url.origin !== portal.origin;
          if (external && !(isFile && portal.hostname.endsWith('.managebac.cn') &&
            new URL(contents.getURL()).origin === portal.origin && url.origin === manageBacStorage &&
            url.pathname.startsWith('/uploads/') && url.searchParams.has('X-Amz-Signature'))) continue;
          // Signed storage URLs rotate. Keep their query out of file identity and saved state.
          const id = keyFor(isFile ? JSON.stringify([portal.origin, subject, url.origin, external?url.pathname:url.href]) : url.href);
          if (isFile) {
            if (seenItems.has(id)) continue;
            seenItems.add(id);
            const filenameSafe = safeName(fileExtension.test(filename) ? filename : url.pathname.split('/').pop());
            const old = state.items[id];
            let download;
            try { download = await downloadFile(portalSession, url, external, old); }
            catch (error) {
              failedFiles++;
              const reason = /^(?:HTTP \d{3}|over 64 MiB)$/.test(error.message) ? error.message : 'check connection or sign in again';
              failures.push({subject, name:filenameSafe, reason});
              continue;
            }
            if (!download) continue;
            const { data, etag } = download;
            const digest = keyFor(data);
            if (digest === old?.digest) {
              old.etag = etag;
              continue;
            }
            const folder = join(directory, 'files', portal.hostname, safeName(subject));
            const name = id.slice(0, 12) + '-' + filenameSafe;
            await mkdir(folder, { recursive: true });
            const siblings = await readdir(folder, { withFileTypes: true });
            let duplicate = false;
            for (const entry of siblings) {
              if (!entry.isFile() || (entry.name !== filenameSafe && !entry.name.endsWith('-' + filenameSafe))) continue;
              const existing = join(folder, entry.name);
              if ((await stat(existing)).size === data.length && keyFor(await readFile(existing)) === digest) {
                duplicate = true;
                break;
              }
            }
            if (!duplicate) {
              await writeFile(join(folder, name + '.tmp'), data);
              await rename(join(folder, name + '.tmp'), join(folder, name));
            }
            if (!duplicate) {
              const workspaceId=state.classes?.find(entry=>entry.name===subject)?.workspaceId;
              await local('school/update', {id, type:'file', subject, name:filenameSafe, digest, workspaceId, model:state.model, host:portal.hostname});
            }
            state.items[id] = { digest, etag };
            await save(state);
            if (!duplicate) {
              files++;
            }
          } else if (isTask(url) && item.title && !/^(?:feedback studio|upload submission|submit coursework|view all discussions|view discussion|上传作业|提交作业|查看所有讨论)$/i.test(item.title)) {
            sections++;
            if (seenItems.has(id) || taskDetails.has(url.href) || visited.has(url.href)) continue;
            taskDetails.set(url.href, { id, item, subject });
            if (pages.length < 240) pages.push(url.href);
           } else if (pages.length < 240 && !visited.has(url.href) && !pages.includes(url.href)) {
            const currentFiles = new URL(address).pathname.match(/^\/student\/classes\/\d+\/files(?:\/|$)/);
            const sameFiles = currentFiles && (url.pathname === currentFiles[0].replace(/\/$/,'') ||
              url.pathname.startsWith(currentFiles[0].replace(/\/$/,'') + '/'));
            if (classNames.size ? !sameFiles : !isPortalPage(url,item.title)) continue;
            if (sameFiles) classNames.set(url.href,subject);
            pages.push(url.href);
            sections++;
          }
        }
      }
      if (!sections && !files) throw Error('No class links were found. In the school window, open a class’s Tasks, IA or Files tab and leave that window open, then sync again.');
      state.last = { checkedAt: new Date().toISOString(), tasks, files, failedFiles, missingDue, modelFailures, failures: failures.slice(0,60) };
      await save(state);
    } finally { if (!window.isDestroyed()) window.destroy(); }
  }

  const sync = () => running ||= run().then(() => { lastError = ''; }).catch(error => {
    lastError = error.message;
  }).finally(() => { running = undefined; });
  const syncNow = async () => {
    await sync();
    if (lastError) throw Error(lastError);
    const {last}=await load();
    const {checkedAt,tasks,files,missingDue,failedFiles,modelFailures}=last;
    return {checkedAt,tasks,files,missingDue,failedFiles,modelFailures};
  };
  ipcMain.handle('scoreler-school-sync', async (event, action, value) => {
    if (event.sender !== getWindow()?.webContents ||
        !event.senderFrame?.url.startsWith('http://127.0.0.1:' + getPort() + '/')) throw Error('Unauthorized school sync request');
    if (action === 'sync') await sync();
    let state = await load();
    if (action === 'save') {
      if (running) throw Error('Wait for the current school sync to finish.');
      const url = value?.url?.trim() ? schoolUrl(value.url.trim()).href : '';
      const classes = (Array.isArray(value?.classes)?value.classes:[]).slice(0,16).map(entry=>{
        const name = typeof entry?.name==='string'?entry.name.trim().slice(0,120):'';
        if(!name)throw Error('Enter a name for each class.');
        return {name,url:classLinks(entry.url).url,...(typeof entry.workspaceId==='string'&&entry.workspaceId?{workspaceId:entry.workspaceId}:{})};
      });
      const origin = classes.length ? new URL(classes[0].url).origin : url ? new URL(url).origin : '';
      if(classes.some(entry=>new URL(entry.url).origin!==origin))throw Error('Use class links from the same school.');
      if(new Set(classes.map(entry=>entry.url)).size!==classes.length)throw Error('Each class link can only be added once.');
      const target = classes.length ? origin+'/student' : url;
      if(new Set(classes.map(entry=>safeName(entry.name).toLowerCase())).size!==classes.length)throw Error('Give each class a distinct name.');
      const model = typeof value?.model?.provider==='string'&&typeof value?.model?.modelId==='string' ? {provider:value.model.provider,modelId:value.model.modelId} : undefined;
      state = { ...state, url:target, classes, model };
      delete state.enabled;
      await save(state);
      lastError = '';
    } else if (action === 'login') {
      if (!state.url) throw Error('Save your school link first.');
      if (!signIn || signIn.isDestroyed()) {
        signIn = view(true);
        signIn.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      }
      const current = signIn.webContents.getURL();
      if (!current || new URL(current).origin !== schoolUrl(state.url).origin) await signIn.loadURL(state.url);
      signIn.focus();
    }
    return { url: state.url, classes: state.classes || [], model: state.model, last: state.last, error: lastError };
  });
  return Object.assign(() => { stopped = true; }, {syncNow});
}
