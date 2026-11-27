import test from 'node:test';
import assert from 'node:assert/strict';
import {deckSanitize} from '../src/cards.js';
import {bookSanitize} from '../src/mistakes.js';
import {collectStudyPassages,findStudyPassages,studyMediaKey} from '../src/study-materials.js';
import {answersMatch,countStudyReview,gradeStudyReview,makeReviewPack,queueReviewPack} from '../src/study-review.js';

test('selected notes keep correct CRLF offsets and do not search other files',()=>{
  const path='生物.md', raw='\r\n  光合作用：叶绿体吸收光能，将二氧化碳和水合成有机物。';
  const passages=collectStudyPassages({
    files:[{path,text:raw},{path:'数学.md',text:'圆周率：圆周长和直径之比。'}],
    recents:[{id:'newer',path},{id:'selected',path}]
  },{ids:['selected']});
  const [source]=findStudyPassages(passages,'光合作用');
  assert.equal(raw.slice(source.value,source.value+source.quote.length),source.quote);
  assert.deepEqual(findStudyPassages(passages,'圆周率'),[]);
  assert.equal(findStudyPassages(passages,'材料要点').length,1);
});

test('slides use stable references after reordering and only include the selected group',()=>{
  const page={id:'s3',ref:'lecture-media/p.jpg',name:'第三页',group:'chapter',studyText:'质量守恒：反应前后的总质量相等。'};
  const recents=[{id:'slides',payload:{group:'chapter'}}];
  const lecture={slides:[{id:'s4',ref:'lecture-media/q.jpg',group:'other',studyText:'另外一页'},page]};
  const [source]=collectStudyPassages({recents,lecture},{ids:['slides']});
  assert.equal(source.ref,studyMediaKey(page));
  assert.equal(source.value,2);
  assert.equal(source.kind,'page');
});

test('a wrong material question creates a source-linked card once and schedules the question',()=>{
  const now=Date.now();
  const [entry]=makeReviewPack([{kind:'para',path:'生物.md',value:0,title:'生物',label:'第 1 段',
    quote:'光合作用：植物利用光能合成有机物并释放氧气。'}],5);
  assert.equal(entry.study.kind,'question');
  assert(answersMatch(' 光合作用。 ',entry.back));
  assert(!answersMatch('呼吸作用',entry.back));
  const {deck,added}=queueReviewPack(deckSanitize(),[entry],now);
  assert.equal(queueReviewPack(deck,[entry],now).added.length,0);
  assert.deepEqual(countStudyReview(deck,now),{cards:0,questions:1,total:1});
  const change=gradeStudyReview(deck,bookSanitize(),added[0],0,now);
  assert(change.filed && change.createdCard);
  assert.deepEqual(countStudyReview(change.deck,now),{cards:1,questions:0,total:1});
  assert.equal(change.deck.cards[1].study.source.path,'生物.md');
  const later=gradeStudyReview(change.deck,change.book,added[0],0,now+600000);
  assert(later.filed && !later.createdCard);
  assert.equal(later.book.items.length,1);
  assert.equal(later.deck.cards.length,2);
});
