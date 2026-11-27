import {buildOverview} from './overview.js';
import {PYTHON_LABS, normalizeLabProgress} from './python-lab.js';
import {coursesOnDay, DAYS, fmtMin, nowInfo, PERIODS} from './schedule.js';
import {daysUntil} from './exams.js';
import {recentMeta} from './recents.js';
import {renderWeekBoard} from './weekboard.js';

const QUICK_TOOLS = [
  ['lecture','课','上课','teal'],['medquiz','题','刷题','violet'],
  ['cards','卡','记忆卡片','amber'],['focus','专','专注','rose'],
  ['scan','扫','扫描','mint'],['notepad','记','记事','slate'],
  ['python','</>','代码','slate'],['assistant','AI','材料助手','teal']
];

function followingLesson(schedule, now) {
  for (let offset=0;offset<8;offset++) {
    const day=new Date(now);
    day.setDate(day.getDate()+offset);
    const info=nowInfo(day,schedule.termStart);
    for (const course of coursesOnDay(schedule,info.day,info.week)) {
      const [start]=PERIODS[course.start-1];
      const end=PERIODS[course.start+course.len-2][1];
      if (!offset && end<=info.minutes) continue;
      const minutes=start-info.minutes;
      const timeUntil=minutes<60 ? minutes+' 分钟后'
        : Math.floor(minutes/60)+' 小时'+(minutes%60?' '+minutes%60+' 分钟':'')+'后';
      const when=offset ? (offset===1?'明天':DAYS[info.day-1]) : minutes<=0?'上课中':timeUntil;
      return {course,time:fmtMin(start),detail:[course.place,when].filter(Boolean).join(' · ')};
    }
  }
  return null;
}

export function renderStudyDesk(container, options) {
  const {state,openMode,openCourse,openReview,review,openAssistant,resume,openRecent,openCatalog,labProgress,openLab,weekboard}=options;
  const now=new Date();
  const summary=buildOverview(state,now.getTime());
  const doc=container.ownerDocument;
  function el(tag,name,value) {
    const node=doc.createElement(tag);
    if (name) node.className=name;
    if (value!=null) node.textContent=value;
    return node;
  }
  function row(title,meta,action,{time='',kind='',id=''}={}) {
    const node=el('button','today-row'+(kind?' today-'+kind:''));
    node.type='button';
    if (id) node.id=id;
    const copy=el('span','today-copy');
    copy.append(el('strong','',title));
    if (meta) copy.append(el('small','',meta));
    if (time) node.append(el('span','today-row-time',time));
    const mark=el('span','today-chevron','›');
    mark.setAttribute('aria-hidden','true');
    node.append(copy,mark);
    node.onclick=action;
    return node;
  }
  function section(title,...nodes) {
    const group=el('section','today-section');
    group.append(el('h2','today-section-title',title),...nodes);
    return group;
  }

  const heading=el('section','today-heading');
  const info=nowInfo(now,state.schedule.termStart);
  const date=el('h1','today-date',(now.getMonth()+1)+'月'+now.getDate()+'日');
  const weekday='星期'+['日','一','二','三','四','五','六'][now.getDay()];
  heading.append(date,el('p','today-date-meta',weekday+(state.schedule.termStart?' · 第 '+info.week+' 教学周':'')));
  const todayDdl=state.exams.exams.filter(exam=>daysUntil(exam.date,now.getTime())===0).length;
  const metrics=el('div','today-metrics');
  metrics.append(el('span','today-metric mint',summary.tasks.coursesToday+' 节课'),
    el('span','today-metric amber',todayDdl+' 个今日截止'),
    el('span','today-metric violet','专注 '+summary.todayStudy.focus+' 段'));
  heading.append(metrics);

  const lesson=followingLesson(state.schedule,now);
  const deadline=summary.exams[0];
  const tasks=[];
  if (lesson) tasks.push(row(lesson.course.name,lesson.detail,()=>openCourse(lesson.course),{time:lesson.time,kind:'lesson'}));
  if (deadline) tasks.push(row(deadline.name,deadline.days===0?'今天截止':deadline.days+' 天后截止',()=>openMode('exams'),{kind:'deadline'}));
  const reviewDetail=review.total
    ? review.cards+' 张卡片 · '+review.questions+' 道题'
    : summary.todayStudy.cards ? '暂无到期项 · 已复习 '+summary.todayStudy.cards+' 张' : '暂无到期项';
  tasks.push(row('今日复习',reviewDetail,openReview,{id:'todayReview',kind:'review'}));
  if (!lesson&&!deadline) tasks.push(row('添加课程','设置学期和每周课程',()=>openMode('schedule'),{kind:'lesson'}));
  const main=el('div','today-main');
  main.append(section('接下来',...tasks));

  if (weekboard) {
    const board=renderWeekBoard(container,weekboard);
    board.classList.add('today-weekboard');
    main.append(board);
  }
  if (resume) main.append(section('接着做', row(resume.title,recentMeta(resume),()=>openRecent(resume),{kind:'resume'})));

  const grid=el('div','today-tools');
  for (const [mode,mark,label,tone] of QUICK_TOOLS) {
    const button=el('button','today-tool');
    button.type='button';
    const glyph=el('span','today-tool-mark '+tone,mark);
    glyph.setAttribute('aria-hidden','true');
    button.append(glyph,el('span','',label));
    button.onclick=mode==='assistant'?openAssistant:()=>openMode(mode);
    grid.append(button);
  }
  main.append(section('常用',grid),row('全部工具','',openCatalog,{kind:'catalog'}));

  if (openLab) {
    const labs=normalizeLabProgress(labProgress);
    const ran=Object.values(labs).filter(entry=>entry.hasRun).length;
    const book=el('details','today-section desk-lab-book');
    book.dataset.pythonLabs='';
    const title=el('summary','today-section-title','Python 实验册');
    title.append(el('span','desk-lab-count',`已运行 ${ran} / ${PYTHON_LABS.length}`));
    book.append(title);
    for (const lab of PYTHON_LABS) {
      const entry=labs[lab.id];
      const button=row(lab.title,entry?.hasRun?'已运行':entry?'进行中':'未开始',()=>openLab(lab.id));
      button.dataset.labId=lab.id;
      book.append(button);
    }
    main.append(book);
  }
  container.replaceChildren(heading,main);
}
