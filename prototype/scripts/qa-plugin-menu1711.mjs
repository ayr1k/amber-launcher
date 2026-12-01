// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';

export async function checkPluginMenu({application,main,name,output}){
 const screenshots=join(output,'screenshots');
 await mkdir(screenshots,{recursive:true});
 for(const [language,width,height] of [['zh-CN',860,760],['en-US',1200,800]]){
  const zh=language==='zh-CN';
  const button=(scope,label)=>scope.getByRole('button',{name:label,exact:true});
  const nav=main.locator('.primary-nav:visible');
  await application.evaluate(({BrowserWindow},[w,h])=>{
   const win=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('amber://app/'));
   win.unmaximize();win.setContentSize(w,h);win.show();
  },[width,height]);
  await main.evaluate(async lang=>{
   const api=window.amberDesktop;
   await api.saveSettings({...await api.settings(),theme:'dark',language:lang});
  },language);
  await main.reload();
  await main.waitForFunction(lang=>document.documentElement.lang===lang,language);
  const plugins=button(nav,zh?'插件':'Plugins'),tools=button(nav,zh?'实用工具':'Tools');
  const modes=main.locator('.mode132');
  await button(modes,zh?'联机':'Online').click();
  await plugins.click();
  await main.locator('[data-mode="online"] .plugin-library').waitFor();
  await button(modes,zh?'本地':'Local').click();
  await tools.click();
  assert.equal(await main.getByRole('button',{name:/Instance health/}).count(),0);
  await plugins.click();
  const hub=main.locator('.plugin-library');
  await hub.getByRole('heading',{name:zh?'插件':'Plugins',exact:true}).waitFor();
  assert.equal(await hub.locator('article').count(),2);
  const scoped=button(hub,zh?'检查此实例':'Inspect instance');
  assert.ok(await scoped.isDisabled());
  await hub.getByRole('combobox').click();
  await hub.getByRole('option',{name:'Acceptance world'}).click();
  await scoped.click();
  const guests=application.windows().filter(p=>p.url().startsWith('amber-plugin:'));
  await Promise.any(guests.map(p=>p.getByRole('heading',{name:zh?'实例健康面板':'Instance health',exact:true}).waitFor({timeout:5000})));
  await main.bringToFront();
  async function capture(section){
   await main.evaluate(()=>document.fonts.ready);
   await main.mouse.move(1,1);
   await main.screenshot({path:join(screenshots,name+'-'+language+'-'+section+'.png'),animations:'disabled'});
  }
  await capture('plugins');
  await button(hub,zh?'管理插件':'Manage plugins').click();
  const manager=main.locator('.plugin-management');
  await manager.getByRole('heading',{name:zh?'开发者模式':'Developer mode'}).waitFor();
  const settingsNav=main.locator('.settings-nav');
  assert.deepEqual((await settingsNav.getByRole('button').allTextContents()).slice(-2),zh?['数据与引导','开发者模式']:['Storage and welcome','Developer mode']);
  const journal=manager.locator('article').filter({hasText:'instance-sessions'});
  const grid=journal.locator('.plugin-grants-grid');
  await grid.scrollIntoViewIfNeeded();
  const controls=grid.getByRole('checkbox');
  assert.equal(await controls.count(),3);
  const storage=grid.getByText(zh?'使用插件私有存储':'Use private plugin storage',{exact:true});
  const check=storage.locator('xpath=ancestor::label/input');
  await storage.click();assert.equal(await check.isChecked(),false);
  await storage.click();assert.equal(await check.isChecked(),true);
  const geometry=await grid.locator('label').evaluateAll(labels=>labels.map(label=>{
   const box=label.querySelector('input').getBoundingClientRect(),title=label.querySelector('.check-title').getBoundingClientRect();
   return {delta:box.y+box.height/2-title.y-title.height/2,gap:title.x-box.right,overflow:label.scrollWidth-label.clientWidth};
  }));
  assert.ok(geometry.every(g=>Math.abs(g.delta)<=1&&g.gap>=6&&g.overflow<=1),JSON.stringify(geometry));
  assert.equal(await manager.locator('button:not(.button.secondary)').count(),0);
  await journal.locator('.inline-actions').first().scrollIntoViewIfNeeded();
  await capture('permissions');
  console.log(name,language,'plugin menu and permissions',JSON.stringify(geometry));
 }
}
