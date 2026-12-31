'use strict';
const {getNavigationBarMetrics}=require('../../../../utils/navigationBarMetrics');
const copy=require('../../../../locales/zh-CN/calendar');
const common=require('../../../../locales/zh-CN/common');
const {callFunction,getErrorText}=require('../../../../utils/api');
const appToast=require('../../../../utils/appToast');
const feedback=require('../../../../locales/zh-CN/requestFeedback');
const orgSession=require('../../../../utils/orgSession');
Component({
  behaviors: [require('../../../../utils/operationEvents').use('ask close copy execute')],
  options:{styleIsolation:'apply-shared'},
  properties:{options:{type:Object,value:{}}},
  lifetimes:{attached:function(){this.initialize();this.resume();},detached:function(){this.dispose();}},
  pageLifetimes:{show:function(){if(!this._visible)this.resume();},hide:function(){this.suspend();}},
  observers:{
    'busy':function(){this.triggerEvent('statechange',{locked:Boolean(this.data.busy),busy:Boolean(this.data.busy)});},
    'confirmation':function(){this.triggerEvent('dialogchange',{visible:Boolean(this.data.confirmation)});}
  },
  data:{copy,common,navTopPx:0,navigationTitle:copy.systemCalendar+' - '+common.brandName,busy:false,notice:'',subscription:null,confirmation:false,action:'create'},
  methods:{
  initialize:function(){this.setData({navTopPx:getNavigationBarMetrics().totalHeight});},
  onResize:function(){this.setData({navTopPx:getNavigationBarMetrics().totalHeight});},
  resume:function(){const contextChange=orgSession.consume(this);if(contextChange.changed)orgSession.invalidateRequests(this);this._visible=true;},
  suspend:function(){this._visible=false;orgSession.invalidateRequests(this);this.setData({subscription:null,confirmation:false,notice:''});},
  dispose:function(){this._disposed=true;this._visible=false;orgSession.invalidateRequests(this);},
  ask:function(e){
    const action=e.currentTarget.dataset.action;
    if(this.data.busy||this.data.confirmation||!['create','revoke'].includes(action))return;
    this.setData({confirmation:true,action,notice:''});
  },
  close:function(){if(!this.data.busy)this.setData({confirmation:false});},
  noop:function(){},
  async execute(){
    if(!this._visible||this._writeInFlight||this.data.busy||!this.data.confirmation)return;
    const action=this.data.action,request=orgSession.beginRequest(this,'subscription');
    const current=()=>this._visible&&!this._disposed&&orgSession.isRequestCurrent(this,request);
    this._writeInFlight=true;this.setData({busy:true,notice:''});
    try{
      const result=await callFunction({name:'manageCalendarSubscription',data:{action}});
      if(!current())return;
      if(!result||result.status!=='success')throw result;
      if(action==='create'&&!['url','server','username','password'].every(key=>typeof result[key]==='string'&&result[key]))throw new Error();
      this.setData({confirmation:false,subscription:action==='create'?result:null,notice:action==='revoke'?copy.subscriptionRevoked:copy.subscriptionCreated});
    }catch(error){
      if(!current())return;
      const reason=getErrorText(error);
      const unknown=!reason||reason===feedback.writeResultUnknown||reason===feedback.unsupportedResult||reason===feedback.writeStillPending;
      // 生成和停用都会让旧地址失效。结果不明时隐藏旧地址，不提供直接重发入口。
      this.setData({confirmation:false,subscription:unknown?null:this.data.subscription});
      if(error&&(error.silent||error.status==='request_cancelled'))return;
      appToast.showModal({
        title:unknown?feedback.unknownTitle:feedback.incompleteTitle,
        content:unknown?(action==='create'?copy.subscriptionResetConfirm:copy.subscriptionStopConfirm):reason,
        showCancel:false
      });
    }
    finally{this._writeInFlight=false;if(!this._disposed)this.setData({busy:false});}
  },
  copy:function(e){
    const item=this.data.subscription,key=e.currentTarget.dataset.key;
    if(!this._visible||this.data.busy||this.data.confirmation||!item||!['url','server','username','password'].includes(key))return;
    const request=orgSession.beginRequest(this,'subscriptionCopy');
    const current=()=>this._visible&&!this.data.confirmation&&this.data.subscription===item&&orgSession.isRequestCurrent(this,request);
    const fail=()=>{if(current())appToast.showModal({title:feedback.incompleteTitle,content:feedback.copyFailed,showCancel:false});};
    if(!item[key]||typeof wx.setClipboardData!=='function')return fail();
    try{
      wx.setClipboardData({data:item[key],showToast:false,fail,success:()=>{
        if(current())appToast.show({state:'success',text:copy.copied});
      }});
    }catch(_){fail();}
  }
  }
});
