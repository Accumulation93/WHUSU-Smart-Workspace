'use strict';

const{getNavigationBarMetrics}=require('../../../../../../../../utils/navigationBarMetrics');


function revealScoringEditor(a,j,e,f){
if(typeof wx==='undefined'||typeof wx.pageScrollTo!=='function')return;
const g=(a._scoringEditorNavigationRevision||0)+1;
a._scoringEditorNavigationRevision=g;
const tab=a.data.activeTab;
const current=()=>a._pageVisible!==false
&&a._scoringEditorNavigationRevision===g&&a.data.activeTab===tab;
const measure=()=>{
if(!current())return;
const c=e?a.selectComponent(e):a;
if(!c||typeof c.createSelectorQuery!=='function')return;
const d=c.createSelectorQuery();
d.select(j).boundingClientRect();
d.selectViewport().scrollOffset();
d.exec(b=>{
if(!current()|| !b|| !b[0]|| !b[1])return;
const top=Number(b[0].top),h=Number(b[1].scrollTop);
if(!Number.isFinite(top)|| !Number.isFinite(h))return;
const i=getNavigationBarMetrics().totalHeight;
if(f&& !f(b[0],i))return;
wx.pageScrollTo({
scrollTop:Math.max(0,top+h-i),
duration:200
});
});
};
if(typeof wx.nextTick==='function')wx.nextTick(measure);
else measure();
}

module.exports={revealScoringEditor};
