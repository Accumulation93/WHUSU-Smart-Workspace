'use strict';

const{getNavigationBarMetrics}=require('../../../../../../../../utils/navigationBarMetrics');


function revealScoringEditor(_0,_1,_2,_3){
if(typeof wx==='undefined'||typeof wx.pageScrollTo!=='function')return;
const _4=(_0._scoringEditorNavigationRevision||0)+1;
_0._scoringEditorNavigationRevision=_4;
const tab=_0.data.activeTab;
const current=()=>_0._pageVisible!==false
&&_0._scoringEditorNavigationRevision===_4&&_0.data.activeTab===tab;
const measure=()=>{
if(!current())return;
const _5=_2?_0.selectComponent(_2):_0;
if(!_5||typeof _5.createSelectorQuery!=='function')return;
const _6=_5.createSelectorQuery();
_6.select(_1).boundingClientRect();
_6.selectViewport().scrollOffset();
_6.exec(_7=>{
if(!current()|| !_7|| !_7[0]|| !_7[1])return;
const top=Number(_7[0].top),_8=Number(_7[1].scrollTop);
if(!Number.isFinite(top)|| !Number.isFinite(_8))return;
const _9=getNavigationBarMetrics().totalHeight;
if(_3&& !_3(_7[0],_9))return;
wx.pageScrollTo({
scrollTop:Math.max(0,top+_8-_9),
duration:200
});
});
};
if(typeof wx.nextTick==='function')wx.nextTick(measure);
else measure();
}

module.exports={revealScoringEditor};
