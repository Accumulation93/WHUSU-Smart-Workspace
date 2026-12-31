'use strict';
const copy=require('../../../../locales/zh-CN/calendar');
const venueCopy=require('../../package-resources/locales/zh-CN/generated/subpackages/venue/pages/venueManage/venueManage');
const {callFunction}=require('../../../../utils/api');
const session=require('../../../../utils/orgSession');
const {navigateToTrustedRoute}=require('../../../../utils/trustedNavigation');
Component({
  behaviors: [require('../../../../utils/operationEvents').use('!')],options:{styleIsolation:'apply-shared'},properties:{sourceKind:String,sourceId:String,occurrenceDate:String},data:{copy,venueCopy,result:null,expanded:false,loading:false,failed:false,notice:''},
  observers:{'sourceKind,sourceId,occurrenceDate':function(){this.setData({expanded:false});this.load();},'result,loading,notice,expanded':function(){if(this._visible)wx.nextTick(()=>{if(this._visible)this.triggerEvent('layout');});}},
  lifetimes:{attached:function(){this._visible=true;this.load();},detached:function(){this._visible=false;session.invalidateRequests(this);}},
  pageLifetimes:{show:function(){this._visible=true;this.load();},hide:function(){this._visible=false;session.invalidateRequests(this);this.setData({result:null,expanded:false});}},
  methods:{async load(){if(!this.properties.sourceId||!this._visible)return;const request=session.beginRequest(this,'participants'),current=()=>this._visible&&session.isRequestCurrent(this,request);this.setData({result:null,loading:true,failed:false,notice:''});try{const result=await callFunction({name:'getCalendarParticipants',data:{sourceKind:this.properties.sourceKind,sourceId:this.properties.sourceId,occurrenceDate:this.properties.occurrenceDate||undefined}});if(!current())return;if(result.status!=='success'){const restricted=['calendar_forbidden','forbidden'].includes(result.status),unavailable=result.status==='calendar_unavailable';this.setData({failed:!restricted&&!unavailable,notice:restricted?copy.participantsRestricted:unavailable?copy.participantsUnavailable:copy.participantsFailed});return;}result.participantsTitle=copy.participantsCount.replace('{count}',String(result.participants.length));this.setData({result});}catch(_){if(current())this.setData({failed:true,notice:copy.participantsFailed});}finally{if(current())this.setData({loading:false});}},
    toggleParticipants:function(){if(this.data.result)this.setData({expanded:!this.data.expanded});},
    edit:function(){
      if(this.data.result&&this.data.result.canEdit)navigateToTrustedRoute('/subpackages/workspace/pages/calendar/calendar?area=edit'
        +'&sourceKind='+encodeURIComponent(this.properties.sourceKind)+'&sourceId='+encodeURIComponent(this.properties.sourceId));
    }
  }
});
