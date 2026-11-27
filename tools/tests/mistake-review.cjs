const assert = require('node:assert/strict');

module.exports = async function checkMistakeReview(page, reloadSavedWorkspace) {
  const {QUIZ_BANK} = await import('../../studio/web/src/quiz-data.js');
  const desk = page.locator('#deskBody');
  await desk.getByRole('button', {name:'刷题',exact:true}).click();
  await page.locator('#mqStart').click();
  const stem = page.locator('#mqQuestion');
  await stem.waitFor({state:'visible'});
  const text = await stem.innerText();
  const current = QUIZ_BANK.find(item => item.q === text);
  assert.ok(current, 'first practice question must come from the built-in bank');
  const wrongOption = current.options.find((_, i) => i !== current.answer);
  await page.locator('#mqOptions').getByText(wrongOption, {exact:true}).click();
  await page.locator('#mqExplain').waitFor({state:'visible'});

  await page.locator('#homeButton').click();
  await desk.getByRole('button',{name:'全部工具',exact:true}).click();
  await page.locator('.home-card[data-mode="mistakes"]').click();
  const item = page.locator('#mistList .mist-item').first();
  await item.locator('.mist-item-head').click();
  assert.equal(await item.locator('.mist-badge').innerText(), current.subject);
  assert.ok((await item.locator('.mist-item-body').innerText()).includes(current.options[current.answer]));
  await item.getByRole('button', {name:'制成复习卡'}).click();
  assert.equal(await item.getByRole('button', {name:'已制卡'}).isDisabled(), true);

  await page.locator('#homeButton').click();
  // Returning from a tool restores its catalog. Return once more to the study desk.
  await page.locator('#catalogHome').click();
  const due = desk.locator('#todayReview');
  assert.match(await due.innerText(), /1 张卡片/);
  await due.click();
  const review=page.locator('#studyFlow');
  const face=review.locator('.study-current-card');
  await face.getByText(current.q,{exact:false}).waitFor();
  await review.getByRole('button',{name:'显示答案'}).click();
  assert.ok((await face.innerText()).includes(current.options[current.answer]));
  await review.getByRole('button',{name:/良好/}).click();
  await review.getByRole('heading',{name:'今天没有到期复习'}).waitFor();
  await review.getByRole('button',{name:'返回',exact:true}).click();
  const completed = /暂无到期项 · 已复习 1 张/;
  assert.match(await due.innerText(), completed, 'study desk should reflect the completed review');
  await reloadSavedWorkspace(page);
  assert.match(await due.innerText(), completed, 'completed review should survive a saved workspace reload');
  return true;
};
