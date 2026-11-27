import {dueCards, previewInterval} from './cards.js';
import {findStudyPassages} from './study-materials.js';
import {answersMatch, countStudyReview, makeReviewPack, packMarkdown, studyNotes} from './study-review.js';

export function bindStudyFlow(dialog, api) {
  const doc = dialog.ownerDocument;
  const heading = dialog.querySelector('h2');
  const body = dialog.querySelector('.study-flow-body');
  const status = dialog.querySelector('.study-flow-status');
  const pages = [];

  function el(tag, name, value) {
    const node = doc.createElement(tag);
    if (name) node.className = name;
    if (value != null) node.textContent = value;
    return node;
  }
  function button(label, action, primary=false) {
    const node = el('button', primary?'study-primary':'study-button', label);
    node.type = 'button';
    node.onclick = action;
    return node;
  }
  function actions(...children) {
    const group = el('div','study-actions');
    group.append(...children);
    return group;
  }
  function refresh(focus=true) {
    const page = pages[pages.length-1];
    heading.textContent = page.title;
    message('');
    body.replaceChildren();
    page.render();
    if (focus) {
      body.scrollTop = 0;
      heading.focus({preventScroll:true});
    }
  }
  function message(text) {
    status.textContent=text;
    status.hidden=!text;
  }
  function push(title, render) {
    pages.push({title,render});
    if (!dialog.open) dialog.showModal();
    refresh();
  }
  function back() {
    if (pages.length>1) { pages.pop(); refresh(); }
    else dialog.close();
    return true;
  }
  function start(title, render) {
    pages.length = 0;
    push(title,render);
  }
  dialog.querySelector('.study-flow-back').onclick = back;
  dialog.addEventListener('cancel', event => { event.preventDefault(); back(); });

  function sourceButton(source) {
    return button(source.title+' · '+source.label, () => {
      push('查看来源', () => {
        body.append(el('h3','study-section-title',source.title),el('p','study-muted',source.label),
          el('blockquote','study-quote',source.quote));
        body.append(actions(button('打开原文', () => api.followSource(source, () => dialog.close()), true)));
      });
    });
  }
  function passageList(sources) {
    const list = el('div','study-sources');
    for (const source of sources) {
      const item = el('article','study-source');
      item.append(el('p','',source.quote),sourceButton(source));
      list.append(item);
    }
    return list;
  }
  function chooseNotes(sources) {
    let draft = studyNotes(sources);
    push('整理成笔记', () => {
      const edit = el('textarea','study-note-text');
      edit.value = draft;
      edit.setAttribute('aria-label','笔记正文');
      edit.oninput = () => { draft=edit.value; };
      body.append(edit, actions(button('保存为笔记', () => {
        if (api.saveNote(draft)) {
          back();
          message('笔记已保存到工作区，可在「最近」打开。');
        }
      }, true)));
    });
  }
  function supplement(material) {
    let draft = '';
    push('补充材料文字', () => {
      const input = el('textarea','study-note-text');
      input.value = draft;
      input.placeholder = '粘贴识别结果或输入课堂要点';
      input.setAttribute('aria-label','材料文字');
      input.oninput = () => { draft = input.value; };
      body.append(el('p','study-muted',material.title),input,actions(button('保存文字',()=>{
        if (!draft.trim()) { api.notify('请先输入材料文字。'); return; }
        const saved = api.saveNote(draft, material);
        if (saved) { dialog.close(); openAssistant([saved]); }
      },true)));
    });
  }
  function openAssistant(ids=[]) {
    let query = '';
    let result = [];
    let asked = false;
    const material = ids.length===1 ? api.recents().find(item=>item.id===ids[0]) : null;
    start('材料助手', () => {
      const form = el('form','study-question-form');
      const input = el('input','study-field');
      input.type = 'search';
      input.placeholder = '问材料里的知识点';
      input.setAttribute('aria-label','材料问题');
      input.value = query;
      const submit = el('button','study-primary','查找依据');
      submit.type = 'submit';
      form.append(input,submit);
      const answer = el('div','study-answer');
      answer.setAttribute('aria-live','polite');
      const all = api.passages(ids.length ? {ids} : {});
      function paint() {
        answer.replaceChildren();
        if (!asked) return;
        if (!result.length) {
          answer.append(el('p','study-muted','没有找到依据。试试材料里的术语，或先补充原文。'));
          return;
        }
        answer.append(el('h3','study-section-title','找到的原文'),passageList(result),
          actions(button('整理成笔记',()=>chooseNotes(result)),
            button('生成复习包',()=>showPack(makeReviewPack(result,5)),true)));
      }
      form.onsubmit = event => {
        event.preventDefault();
        query=input.value.trim();
        if (!query) return;
        asked=true;
        result=findStudyPassages(all,query);
        paint();
      };
      body.append(el('p','study-mode',material ? '离线模式 · '+material.title : '离线模式 · 本机文本材料'));
      if (all.length) {
        body.append(form,actions(button('查看材料要点',()=>{
          input.value='材料要点';
          form.requestSubmit ? form.requestSubmit() : form.onsubmit({preventDefault(){}});
        })),answer);
        paint();
      } else {
        body.append(el('p','study-muted',material ? '这份材料暂时没有可检索的文字。' : '先导入文本、写一份笔记或在「上课」导入 PPT。'));
        if (material) body.append(actions(button('补充文字',()=>supplement(material),true)));
        else body.append(actions(button('去最近',()=>{dialog.close();api.openRecents();},true)));
      }
    });
  }

  function showPack(entries) {
    push('复习包预览', () => {
      if (!entries.length) {
        body.append(el('p','study-muted','所选范围没有可生成复习内容的文字。'));
        return;
      }
      const count = entries.filter(item=>item.study.kind==='question').length;
      body.append(el('p','study-mode',(entries.length-count)+' 张卡片 · '+count+' 道题 · 离线生成'),
        actions(button('加入今日复习',()=>{if (api.addPack(entries)) dialog.close();},true),
          button('导出 Markdown',()=>api.exportPack(packMarkdown(entries)))));
      const preview = el('div','study-sources');
      for (const entry of entries) {
        const item = el('article','study-source');
        item.append(el('h3','study-section-title',entry.front),el('p','',entry.back),sourceButton(entry.study.source));
        preview.append(item);
      }
      body.append(preview);
    });
  }
  function openPack(ids=[]) {
    const material = ids.length===1 ? api.recents().find(item=>item.id===ids[0]) : null;
    let scope = ids.length ? 'selected' : 'all';
    let count = '5';
    start('生成复习包', () => {
      const form = el('form','study-pack-form');
      function selector(label,value,options,onChange) {
        const row = el('label','study-form-row',label);
        const select = el('select','study-field');
        for (const [key,name] of options) {
          const option=el('option','',name);
          option.value=key;select.append(option);
        }
        select.value=value;
        select.onchange=()=>onChange(select.value);
        row.append(select);
        return row;
      }
      const scopes = [...(ids.length?[['selected','已选 '+ids.length+' 份材料']]:[]),['week','本周材料'],['all','全部文本材料']];
      if (material?.courseId) scopes.splice(1,0,['course','同一门课']);
      const submit=el('button','study-primary','生成预览');
      submit.type='submit';
      form.append(selector('材料范围',scope,scopes,value=>scope=value),
        selector('最多生成',count,[['5','5 项'],['10','10 项'],['20','20 项']],value=>count=value),submit);
      form.onsubmit=event=>{
        event.preventDefault();
        const passages=api.passages(scope==='selected'?{ids}:{scope,courseId:material?.courseId});
        showPack(makeReviewPack(passages,Number(count)));
      };
      body.append(form);
    });
  }

  function openReview() {
    let answer = '';
    let revealed = false;
    let result = '';
    let resultSource = null;
    start('今日复习', () => {
      if (result) {
        const feedback=el('p','study-feedback',result);
        feedback.setAttribute('role','status');
        body.append(feedback);
        if(resultSource)body.append(actions(sourceButton(resultSource)));
      }
      const now=Date.now();
      const deck=api.deck();
      const item=dueCards(deck,now)[0];
      const count=countStudyReview(deck,now);
      body.append(el('p','study-mode',count.cards+' 张到期卡片 · '+count.questions+' 道到期题'));
      if (!item) {
        body.append(el('h3','study-section-title','今天没有到期复习'),
          actions(button('从材料生成新卡',()=>openPack(),true),
            button('查看记忆卡片',()=>{dialog.close();api.openCards();})));
        return;
      }
      const question=item.study?.kind==='question';
      const card=el('section','study-current-card');
      card.append(el('h3','study-section-title',item.front));
      const grade=(rating,feedback)=>{
        const change=api.grade(item.id,rating);
        if (!change) { refresh(); return; }
        result=feedback+(change.filed ? ' · 已记入错题本' : '')+(change.createdCard ? ' · 已生成复习卡' : '');
        resultSource=item.study?.source || null;
        answer='';revealed=false;
        refresh();
      };
      if (question) {
        const form=el('form','study-question-form');
        const input=el('input','study-field');input.placeholder='输入术语';
        input.setAttribute('aria-label','术语答案');input.value=answer;input.maxLength=180;
        input.oninput=()=>answer=input.value;
        const ok=el('button','study-primary','提交答案');ok.type='submit';
        form.append(input,ok);
        form.onsubmit=event=>{
          event.preventDefault();
          if (!answer.trim()) return;
          const right=answersMatch(answer,item.back);
          grade(right?2:0,right?'答对了':'参考答案：'+item.back);
        };
        card.append(form,actions(button('没想起来',()=>grade(0,'参考答案：'+item.back))));
      } else if (revealed) {
        card.append(el('p','study-quote',item.back),actions(...['忘了','困难','良好','轻松'].map((label,rating)=>
          button(label+' · '+previewInterval(item,rating,now),()=>grade(rating,'复习已记录'),rating===2))));
      } else {
        card.append(actions(button('显示答案',()=>{revealed=true;refresh(false);},true)));
      }
      if (item.study && !question && revealed) card.append(sourceButton(item.study.source));
      body.append(card);
    });
  }
  return {openAssistant,openPack,openReview,back,message,dialog};
}
