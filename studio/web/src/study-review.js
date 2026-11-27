import {addCard, deckSanitize, dueCards, reviewCard} from './cards.js';
import {addMistake, updateMistake, makeMistakeCard} from './mistakes.js';
import {studyReference} from './study-materials.js';

const MAX_CARDS = 500;

export function makeReviewPack(passages, count) {
  const limit = [5,10,20].includes(Number(count)) ? Number(count) : 5;
  const seen = new Set();
  const entries = [];
  for (const passage of passages) {
    const source = studyReference(passage);
    if (!source || seen.has(source.quote)) continue;
    seen.add(source.quote);
    const quote = source.quote.replace(/^[-*#>]+\s*/, '');
    const definition = quote.match(/^([^：:\n。！？]{2,32})[：:]\s*(.{6,})$/);
    const term = definition?.[1].trim();
    const clue = definition?.[2].trim();
    if (term && clue && !clue.toLowerCase().includes(term.toLowerCase()) && !/^\d+[.、]/.test(term)) {
      entries.push({front:'填出术语：'+clue, back:term, study:{kind:'question', source}});
    } else {
      entries.push({front:'回想「'+source.title+'」'+(source.label||'这段材料')+'的要点', back:quote, study:{kind:'card', source}});
    }
    if (entries.length>=limit) break;
  }
  return entries;
}

export function queueReviewPack(deck, entries, now) {
  let next = deckSanitize(deck);
  const added = [];
  let duplicates = 0;
  for (const entry of entries) {
    const source = studyReference(entry.study?.source);
    if (!source) continue;
    const exists = next.cards.some(card => card.study?.source.quote===source.quote
      && card.front===entry.front && card.back===entry.back);
    if (exists) { duplicates += 1; continue; }
    if (next.cards.length>=MAX_CARDS) break;
    const result = addCard(next, entry.front, entry.back, now, entry.study);
    if (!result.ok) continue;
    next = result.deck;
    added.push(result.card.id);
  }
  return {deck:next, added, duplicates};
}

export function countStudyReview(deck, now) {
  const due = dueCards(deck, now);
  const questions = due.filter(item => item.study?.kind==='question').length;
  return {cards:due.length-questions, questions, total:due.length};
}

export function answersMatch(input, expected) {
  const clean = value => String(value || '').normalize('NFKC').toLowerCase().trim().replace(/[。.!！?？]+$/, '').trim();
  return !!clean(input) && clean(input)===clean(expected);
}

export function gradeStudyReview(deck, mistakes, id, rating, now) {
  let next = deckSanitize(deck);
  const original = next.cards.find(card => card.id===id && card.due<=now);
  if (!original) return null;
  next.cards = next.cards.map(card => card.id===id ? reviewCard(card,rating,now) : card);
  let book = mistakes;
  let filed = false;
  let createdCard = false;
  if (rating===0 && original.study?.kind==='question') {
    const quizId = 'study-question:'+id;
    const existing = book.items.find(item => item.quizId===quizId);
    const result = existing
      ? updateMistake(book,existing.id,{mastery:0},now)
      : addMistake(book,{subject:'其他',title:original.front.slice(0,100),question:original.front,
        answer:original.back,reason:original.study.source.title+' · '+original.study.source.label,quizId},now);
    if (result.ok) {
      book = result.book;
      filed = true;
      const card = makeMistakeCard(book,next,existing?.id || result.item.id,now);
      if (card.ok) {
        book = card.book;
        next = card.deck;
        const id = book.items.find(item => item.quizId===quizId).reviewCardId;
        next.cards = next.cards.map(entry => entry.id===id ? {...entry,study:{kind:'card',source:original.study.source}} : entry);
        createdCard = true;
      }
    }
  }
  return {deck:next, book, filed, createdCard, metric:original.study?.kind==='question' ? 'quiz' : 'cards'};
}

export function studyNotes(sources) {
  return '# 材料整理\n\n'+sources.map(source =>
    '## '+source.title+' · '+source.label+'\n\n'+source.quote).join('\n\n');
}

export function packMarkdown(entries) {
  return '# 复习包\n\n'+entries.map((entry,index) =>
    '## '+(index+1)+'. '+entry.front+'\n\n答案：'+entry.back+'\n\n来源：'+entry.study.source.title+' · '+entry.study.source.label+'\n\n'+entry.study.source.quote).join('\n\n');
}
