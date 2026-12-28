'use strict';

const{getNavigationBarMetrics}=require('../../../../../../../../utils/navigationBarMetrics');


function revealScoringEditor(page,selector,componentSelector,shouldScroll){
if(typeof wx==='undefined'||typeof wx.pageScrollTo!=='function')return;
const revision=(page._scoringEditorNavigationRevision||0)+1;
page._scoringEditorNavigationRevision=revision;
const tab=page.data.activeTab;
const current=()=>page._pageVisible!==false
&&page._scoringEditorNavigationRevision===revision&&page.data.activeTab===tab;
const measure=()=>{
if(!current())return;
const owner=componentSelector?page.selectComponent(componentSelector):page;
if(!owner||typeof owner.createSelectorQuery!=='function')return;
const query=owner.createSelectorQuery();
query.select(selector).boundingClientRect();
query.selectViewport().scrollOffset();
query.exec(result=>{
if(!current()|| !result|| !result[0]|| !result[1])return;
const top=Number(result[0].top),scrollTop=Number(result[1].scrollTop);
if(!Number.isFinite(top)|| !Number.isFinite(scrollTop))return;
const inset=getNavigationBarMetrics().totalHeight;
if(shouldScroll&& !shouldScroll(result[0],inset))return;
wx.pageScrollTo({
scrollTop:Math.max(0,top+scrollTop-inset),
duration:200
});
});
};
if(typeof wx.nextTick==='function')wx.nextTick(measure);
else measure();
}

module.exports={revealScoringEditor};
