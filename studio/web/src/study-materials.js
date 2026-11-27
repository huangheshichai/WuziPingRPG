// Index source passages on demand so there is no second copy of a user's workspace files.
export const LECTURE_NOTE = '课堂笔记.md';
const MAX_EXCERPT = 420;
const MAX_BLOCKS = 1200;
const WEEKDAYS = 7;
const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';

export function studyReference(raw) {
  if (!raw || typeof raw !== 'object' || !['para', 'page', 'time'].includes(raw.kind)) return null;
  const path = text(raw.path, 200);
  const ref = text(raw.ref, 200);
  if (raw.kind === 'para' ? !path : !ref) return null;
  const value = Number(raw.value);
  if (!Number.isFinite(value) || value < 0) return null;
  const quote = text(raw.quote, MAX_EXCERPT).trim();
  if (!quote) return null;
  return {kind:raw.kind, path, ref, value, quote, title:text(raw.title, 160) || path || '课堂材料', label:text(raw.label, 60)};
}

export function studyMediaKey(item) {
  const ref = item?.ref || item?.data;
  if (typeof ref!=='string') return '';
  if (ref.startsWith('lecture-media/')) return ref;
  if (!ref.startsWith('data:')) return '';
  // Browser and older snapshots can have inline media. Keep the reference small.
  let hash=2166136261;
  const step=Math.max(1,Math.floor(ref.length/128));
  for(let offset=0;offset<ref.length;offset+=step) hash=Math.imul(hash^ref.charCodeAt(offset),16777619);
  return 'inline:'+String(item.id||'audio')+':'+ref.length+':'+(hash>>>0).toString(36);
}

function passages(body) {
  const result = [];
  const input = text(body, 28000);
  const lines = /[^\r\n]+/g;
  let paragraph = 0;
  let line;
  while ((line=lines.exec(input))) {
    const content = line[0].trim();
    if (content.length < 4 || /^([#>*_~-]+\s*)?$/.test(content)) continue;
    paragraph += 1;
    const begin = line.index + line[0].indexOf(content);
    for (let start = 0; start < content.length && result.length < 80; start += MAX_EXCERPT) {
      const quote = content.slice(start, start + MAX_EXCERPT).trim();
      if (quote.length >= 4) result.push({quote, value:begin + start + content.slice(start).indexOf(quote), label:'第 '+paragraph+' 段'});
    }
    if (result.length >= 80) break;
  }
  return result;
}

/** Select only materials with readable text. A recording can use its real timestamped notes. */
export function collectStudyPassages({files=[], recents=[], lecture={}}={}, {ids, scope='all', courseId='', now=Date.now()}={}) {
  const selection = ids ? new Set(ids) : null;
  const weekStart = new Date(now);
  weekStart.setHours(0,0,0,0);
  weekStart.setDate(weekStart.getDate() - (weekStart.getDay() + 6) % WEEKDAYS);
  const byPath = new Map();
  for (const item of recents) {
    const path=item.path||item.payload?.textPath;
    if (!path || (selection && !selection.has(item.id))) continue;
    if (!byPath.has(path)) byPath.set(path,item);
  }
  const include = item => (!selection || (item && selection.has(item.id)))
    && (scope!=='week' || (item && item.openedAt>=weekStart.getTime()))
    && (scope!=='course' || (courseId && item?.courseId===courseId));
  const result = [];
  for (const file of files) {
    if (!/\.(md|txt|markdown)$/i.test(file.path) && !(selection && byPath.has(file.path))) continue;
    const item = byPath.get(file.path);
    const audioRef = file.path===LECTURE_NOTE ? studyMediaKey(lecture.audio) : '';
    const audioItem = audioRef && recents.find(recent => recent.format==='audio' && recent.payload?.ref===audioRef);
    const audioSelected = !!audioItem && !!selection?.has(audioItem.id);
    if (!include(audioSelected ? audioItem : item)) continue;
    const title = (audioSelected ? audioItem.title : item?.title) || file.path.split('/').pop();
    const stamps = audioSelected ? [...lecture.notes || []].sort((a,b) => a.pos-b.pos) : [];
    let nearest;
    let stampIndex = 0;
    for (const part of passages(file.text)) {
      while (stampIndex<stamps.length && stamps[stampIndex].pos<=part.value) nearest = stamps[stampIndex++];
      const source = audioSelected && nearest
        ? {...part, path:file.path, kind:'time', ref:audioRef, value:nearest.time, label:'录音 '+formatAnchorTime(nearest.time)}
        : {...part, path:file.path, kind:'para'};
      result.push({...source, title});
      if (result.length>=MAX_BLOCKS) return result;
    }
  }
  for (const [index, slide] of (lecture.slides || []).entries()) {
    const ref = studyMediaKey(slide);
    if (!ref) continue;
    const item = recents.find(recent => (!selection || selection.has(recent.id))
      && (recent.payload?.ref===ref || (slide.group && recent.payload?.group===slide.group)));
    if (!include(item)) continue;
    for (const {quote} of passages(slide.studyText)) {
      result.push({kind:'page', ref, value:index+1, title:slide.name || item?.title || '课堂 PPT', label:'第 '+(index+1)+' 页', quote});
      if (result.length>=MAX_BLOCKS) return result;
    }
  }
  return result;
}

export function formatAnchorTime(seconds) {
  const rounded = Math.floor(seconds);
  return Math.floor(rounded/60)+':'+String(rounded%60).padStart(2,'0');
}

function tokens(value) {
  const clean = value.toLowerCase().normalize('NFKC');
  const terms = clean.match(/[a-z0-9]+/g) || [];
  for (const run of clean.match(/[\u3400-\u9fff]+/g) || []) {
    if (run.length===1) terms.push(run);
    else for (let i=0; i<run.length-1; i++) terms.push(run.slice(i,i+2));
  }
  return terms;
}

/** Rank locally by query-term coverage and exact phrase, with short passages preferred on ties. */
export function findStudyPassages(passages, query, limit=8) {
  const clean = text(query, 220).trim().toLowerCase().normalize('NFKC');
  if (!clean) return [];
  if (/^(?:(?:这(?:一)?页|材料)的?)?(?:重点|要点|总结|摘要|概括)[？?。！!\s]*$/.test(clean)) return passages.slice(0, Math.min(4, limit));
  const terms = [...new Set(tokens(clean))].filter(term => !['什么','是什','请问','如何','请帮','有关','哪些','的是'].includes(term));
  if (!terms.length) return [];
  return passages.map(source => {
    const body = (source.title+' '+source.quote).toLowerCase().normalize('NFKC');
    const matches = terms.filter(term => body.includes(term)).length;
    return {source, score:matches ? matches/terms.length + (body.includes(clean) ? 1 : 0) : 0};
  }).filter(hit => hit.score>0 && (hit.score>=0.25 || terms.length<5))
    .sort((a,b) => b.score-a.score || a.source.quote.length-b.source.quote.length)
    .slice(0,limit).map(hit => hit.source);
}
