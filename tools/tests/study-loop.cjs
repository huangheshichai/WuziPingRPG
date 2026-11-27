const assert = require('node:assert/strict');

module.exports = async function checkStudyLoop(browser, url) {
  const page = await browser.newPage({viewport:{width:390,height:844}, acceptDownloads:true});
  const outside = [];
  const errors = [];
  const origin = new URL(url).origin;
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin!==origin) outside.push(request.url());
  });
  page.on('pageerror', error => errors.push(error.message));
  const quote = '光合作用：植物利用光能合成有机物并释放氧气。';
  try {
    await page.addInitScript(quote => {
      const key='ember-studio-v1';
      if(localStorage.getItem(key))return;
      const files=[{path:'生物.md',text:quote},{path:'数学.md',text:'圆周率：圆的周长与直径的比值。'}];
      const recents=files.map((file,i)=>({id:'fixture-'+i,path:file.path,title:file.path,format:'note',openedAt:Date.now()-i}));
      localStorage.setItem(key,JSON.stringify({version:1,files,recents,active:files[0].path}));
    },quote);
    await page.goto(url,{waitUntil:'networkidle'});
    await page.locator('#todayReview').waitFor({state:'visible'});
    const handle=await page.locator('#aiEdgeHandle').boundingBox();
    const x=handle.x+handle.width/2,y=handle.y+handle.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-85,y,{steps:8});
    await page.mouse.up();
    const flow=page.locator('#studyFlow');
    await flow.getByRole('heading',{name:'材料助手'}).waitFor();
    await flow.getByRole('searchbox').fill('不相关的火星引力');
    await flow.getByRole('button',{name:'查找依据'}).click();
    await flow.getByText('没有找到依据。',{exact:false}).waitFor();
    await flow.getByRole('searchbox').fill('光合作用');
    await flow.getByRole('button',{name:'查找依据'}).click();
    await flow.getByText(quote,{exact:true}).waitFor();
    await flow.getByRole('button',{name:'整理成笔记'}).click();
    assert.match(await flow.getByRole('textbox').inputValue(),/光合作用/);
    await flow.getByRole('button',{name:'保存为笔记'}).click();
    await flow.getByText('笔记已保存到工作区',{exact:false}).waitFor();
    await flow.getByRole('button',{name:'生物.md · 第 1 段',exact:true}).click();
    await flow.getByRole('button',{name:'打开原文'}).click();
    await page.waitForFunction(quote=>window.Studio.view.state.sliceDoc(
      window.Studio.view.state.selection.main.from,window.Studio.view.state.selection.main.to)===quote,quote);
    await page.evaluate(()=>window.Studio.back());

    await page.locator('#studioTabbar').getByRole('tab',{name:'最近',exact:true}).click();
    await page.getByRole('tab',{name:'按格式'}).click();
    await page.locator('#recentSelect').click();
    await page.locator('.recent-row[data-id="fixture-0"] .recent-main').click();
    await page.locator('.recent-row[data-id="fixture-1"] .recent-main').click();
    await page.locator('#recentPack').click();
    await flow.getByRole('button',{name:'生成预览'}).click();
    await flow.getByText('0 张卡片 · 2 道题',{exact:false}).waitFor();
    const download=page.waitForEvent('download');
    await flow.getByRole('button',{name:'导出 Markdown'}).click();
    assert.equal((await download).suggestedFilename(),'天工复习包.md');
    await flow.getByRole('button',{name:'加入今日复习'}).click();
    await page.locator('#studioTabbar').getByRole('tab',{name:'首页',exact:true}).click();
    await page.locator('#todayReview').getByText('0 张卡片 · 2 道题',{exact:true}).waitFor();
    await page.locator('#todayReview').click();
    await flow.getByRole('textbox',{name:'术语答案'}).fill('记错的答案');
    await flow.getByRole('button',{name:'提交答案'}).click();
    await flow.getByText('已记入错题本',{exact:false}).waitFor();
    const result = await page.evaluate(()=>{
      window.Studio.flush();
      const s=window.Studio.getState();
      return {mistakes:s.mistakes.items.length, cards:s.cards.cards.length, notes:s.files.length};
    });
    assert.deepEqual(result,{mistakes:1,cards:3,notes:3});
    await page.reload({waitUntil:'networkidle'});
    await page.locator('#todayReview').getByText('1 张卡片 · 1 道题',{exact:true}).waitFor();
    await page.evaluate(()=>window.StudioNative.receive({type:'moduleReturned',id:'scan',uri:'content://test/scan1',
      title:'课堂扫描.pdf',pages:1,text:'生态位：物种在群落中利用资源的方式。'}));
    await page.locator('#studioTabbar').getByRole('tab',{name:'最近',exact:true}).click();
    const scan=page.locator('.recent-row').filter({hasText:'课堂扫描.pdf'});
    await scan.getByRole('button',{name:'更多操作'}).click();
    await scan.getByRole('button',{name:'整理材料'}).click();
    await flow.getByRole('searchbox').fill('生态位');
    await flow.getByRole('button',{name:'查找依据'}).click();
    await flow.getByText('生态位：物种在群落中利用资源的方式。',{exact:true}).waitFor();
    assert.deepEqual(outside,[],'material workflow should make no external network request');
    assert.deepEqual(errors,[]);
    return {savedNote:true, citation:true, reviewPack:true, markdownExport:true, mistakeRecorded:true, persisted:true, scanTextHandoff:true, externalRequests:0};
  } finally {
    await page.close();
  }
};
