const orgSession = require('../../../../../../../../utils/orgSession');
const copy = require('../../../../../locales/zh-CN/scoringExtension').location;

// 微信地图会隐藏页面；仅这次系统地图操作按会话和草稿代次校验。
function selectLocation(page, map) {
  if(page.data.activityLocating || (page.data.loadingMap || {}).saveActivity)return;
  const snapshot=orgSession.getSnapshot(), revision=page._activityDraftRevision, id=page.data.activityForm.id;
  const operation={}; page._activityLocationOperation=operation;
  const current=()=>page._activityLocationOperation===operation && orgSession.isCurrent(snapshot) && page._activityDraftRevision===revision && page.data.activityForm.id===id;
  const api=map?wx.chooseLocation:wx.getLocation;
  if(typeof api!=='function'){wx.showModal({title:copy.title,content:map?copy.mapUnsupported:copy.setupUnsupported,showCancel:false});return;}
  page.setData({activityLocating:true});
  const options={
    success(result){
      if(!current())return;
      if(!Number.isFinite(result.latitude)||Math.abs(result.latitude)>90||!Number.isFinite(result.longitude)||Math.abs(result.longitude)>180){wx.showModal({title:copy.title,content:copy.placeInvalid,showCancel:false});return;}
      const name=typeof result.name==='string'?result.name.trim():'';
      const address=typeof result.address==='string'?result.address.trim():'';
      page.setData({'activityForm.locationPolicy':Object.assign({},page.data.activityForm.locationPolicy,{latitude:result.latitude,longitude:result.longitude,coordinateType:map?'gcj02':'wgs84',name:map?name:'',address:map?address:''})});
    },
    fail(error){
      if(!current())return;
      const message=String(error && error.errMsg || '');
      if(map && /cancel/i.test(message))return;
      const content=/auth deny|auth denied|permission|authorize|privacy/i.test(message)?copy.setupPermissionDenied:/timeout/i.test(message)?copy.setupTimedOut:map?copy.mapUnavailable:copy.setupUnavailable;
      wx.showModal({title:copy.title,content,showCancel:false});
    },
    complete(){if(current()){page._activityLocationOperation=null;page.setData({activityLocating:false});}}
  };
  if(!map)options.type='wgs84';
  try { api(options); }
  catch(error) { options.fail(error); options.complete(); }
}
module.exports={selectLocation};
