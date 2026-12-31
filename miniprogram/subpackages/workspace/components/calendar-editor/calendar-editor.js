'use strict';
const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const appToast = require('../../../../utils/appToast');
const {getNavigationBarMetrics}=require('../../../../utils/navigationBarMetrics');
const copy=require('../../../../locales/zh-CN/calendar');
const authorization = require('../../../../locales/zh-CN/authorization');
const feedback=require('../../../../locales/zh-CN/requestFeedback');
const relations=require('../../../../locales/zh-CN/identityNatureRelations');
const common=require('../../../../locales/zh-CN/common');
const view=require('../../package-resources/utils/calendarView');
const time=require('../../../../utils/dateTime');
const {callFunction}=require('../../../../utils/api');
const orgSession=require('../../../../utils/orgSession');
const frequencies=['none','daily','weekly','monthly','yearly'],scopes=['instance','following','series'],reminders=[-1,0,5,15,30,60,1440];
Component({
  behaviors: [require('../../../../utils/operationEvents').use('!decorate dispose initialize onResize picker resume suspend targets'), pageKeyboardBehavior],
  options:{styleIsolation:'apply-shared'},
  properties:{options:{type:Object,value:{}}},
  lifetimes:{attached:function(){this.initialize(this.properties.options);this.resume();},detached:function(){this.dispose();}},
  pageLifetimes:{show:function(){if(!this._visible)this.resume();},hide:function(){this.suspend();}},
  observers:{
    'pickerVisible':function(){this.triggerEvent('dialogchange',{visible:Boolean(this.data.pickerVisible)});},
    'busy':function(){this.triggerEvent('statechange',{locked:Boolean(this.data.busy),busy:Boolean(this.data.busy)});}
  },
  data:{copy,common,navTopPx:0,navigationTitle:copy.edit+' - '+common.brandName,loading:true,busy:false,saved:false,failed:false,readonly:false,notice:'',draft:view.blank('2026-01-01'),metadata:{},sourceKind:'',pickerVisible:false,
    frequencyIndex:0,frequencyLabels:frequencies.map(value=>copy[value]),scopeIndex:0,scopeLabels:scopes.map(value=>copy[value]),
    reminderIndex:3,reminderLabels:[copy.reminderNone,copy.reminderStart,copy.reminderFive,copy.reminderFifteen,copy.reminderThirty,copy.reminderHour,copy.reminderDay],endMode:0,endModes:[copy.unlimited,copy.byDate,copy.byCount],weekdays:[]},
  methods:{
  initialize:function(options){this._options=options;this.setData({navTopPx:getNavigationBarMetrics().totalHeight});this.setData({sourceKind:options.sourceKind||'',draft:view.blank(options.date||time.formatAbsoluteDate(new Date()))});},
  onResize:function(){this.setData({navTopPx:getNavigationBarMetrics().totalHeight});},
  resume:function(){
    const contextChange=orgSession.consume(this);
    this._visible=true;
    if(contextChange.changed){
      orgSession.invalidateRequests(this);
      // 旧岗位请求可在切回同一岗位后返回，不允许再解锁或清除当前草稿。
      this._writeInFlight=null;
      this._loaded=false;
      this._original=null;
      this._scopeDrafts=null;
      this._confirmingSave=null;
      this._lastPayload='';
      this._requestId='';
      this.setData({draft:view.blank(this._options.date||time.formatAbsoluteDate(new Date())),metadata:{},saved:false,busy:false});
    }
    if(this.data.saved){this.triggerEvent('saved');return;}
    if(!this._loaded&&!this._writeInFlight)this.load();
  },
  suspend:function(){this._visible=false;orgSession.invalidateRequests(this);this.setData({pickerVisible:false,loading:false});},
  dispose:function(){this._disposed=true;this._visible=false;orgSession.invalidateRequests(this);this._original=null;this._scopeDrafts=null;},
  async load(){
    const request=orgSession.beginRequest(this,'calendarEdit'),current=()=>this._visible&&orgSession.isRequestCurrent(this,request);
    this.setData({loading:true,failed:false,readonly:false,notice:''});
    this._scopeDrafts=null;
    this._autoEndDate=false;
    try{
      const config=await callFunction({name:'getCalendarConfiguration',data:{}});if(!current())return;if(config.status!=='success')throw new Error(config.message||copy.operationFailed);
      let draft=this.data.draft;
      if(this._options.sourceKind){const result=await callFunction({name:'getCalendarParticipants',data:{sourceKind:this._options.sourceKind,sourceId:this._options.sourceId,edit:true}});if(!current())return;if(result.status!=='success')throw new Error(result.message||copy.operationFailed);if(!result.canEdit){this._loaded=true;this.setData({loading:false,readonly:true,notice:copy.participantSettingsReadOnly});return;}draft=Object.assign({},draft,{targets:result.targets,version:result.version});
        // 以参会条件读取时的目录为准，旧接口未返回的字段继续使用基础配置。
        for(const key of ['people','natures','departments','identities','workGroups']){
          if(Array.isArray(result[key]))config[key]=result[key];
        }
      }
      else if(this._options.id){const result=await callFunction({name:'getCalendar',data:Object.assign({},view.period(this._options.date,'week',config.timezoneOffset),{managed:true,detailId:this._options.id,occurrenceDate:this._options.date})});if(!current())return;if(result.status!=='success')throw new Error(result.message||copy.operationFailed);const item=result.items.find(value=>value.id===this._options.id&&value.occurrenceDate===this._options.date);if(!item||!item.canUpdate)throw new Error(copy.unavailable);this._original=item;this._scopeDrafts=view.createScopeDrafts(item,config.timezoneOffset);draft=JSON.parse(JSON.stringify(this._scopeDrafts.occurrence.draft));}
      this._loaded=true;this._context=orgSession.getSnapshot().contextId;
      this._legacyNatureEdit=(draft.targets||[]).some(clause=>clause.type==='scope'&&clause.natureIds==null&&!clause.sameNature);
      this.setData({draft,metadata:config,loading:false,frequencyIndex:frequencies.indexOf(draft.recurrence.frequency),scopeIndex:scopes.indexOf(draft.scope),reminderIndex:Math.max(0,reminders.indexOf(draft.reminders[0]===undefined?-1:draft.reminders[0])),endMode:draft.recurrence.until?1:draft.recurrence.count?2:0});this.decorate();
    }catch(error){if(current())this.setData({loading:false,failed:true,notice:error.message||copy.operationFailed});}
  },
  decorate:function(){this.setData({weekdays:copy.weekdays.map((label,index)=>({label,value:index+1,selected:(this.data.draft.recurrence.weekdays||[]).includes(index+1)}))});},
  field:function(e){
    if(this.data.busy||this.data.saved)return;
    const field=e.currentTarget.dataset.field,value=e.detail.value;
    if(!['title','description','location','startDate','endDate','startTime','endTime'].includes(field))return;
    const patch={['draft.'+field]:value};
    if(field==='endDate')this._autoEndDate=false;
    if(field==='startDate'&&value&&this._autoEndDate)patch['draft.endDate']=view.addDays(value,1);
    this.setData(patch);
  },
  allDay:function(e){
    const allDay=Boolean(e.detail.value),draft=this.data.draft;
    if(this.data.busy||this.data.saved||allDay===draft.allDay)return;
    const patch={'draft.allDay':allDay};
    // 全天结束日不包含当天。只撤销本次自动补齐的一天，已有跨日和手动选择不变。
    if(allDay){
      this._autoEndDate=Boolean(draft.startDate&&draft.endDate&&draft.endDate<=draft.startDate);
      if(this._autoEndDate)patch['draft.endDate']=view.addDays(draft.startDate,1);
    }else if(this._autoEndDate){
      patch['draft.endDate']=draft.startDate;
      this._autoEndDate=false;
    }
    this.setData(patch);
  },
  visibility:function(e){this.setData({'draft.visibility':e.detail.value?'organization':'private'});},
  frequency:function(e){const index=Number(e.detail.value);this.setData({frequencyIndex:index,'draft.recurrence.frequency':frequencies[index]});},
  ruleField:function(e){const key=e.currentTarget.dataset.field;if(['interval','count','until'].includes(key))this.setData({['draft.recurrence.'+key]:key==='until'||e.detail.value===''?e.detail.value:Number(e.detail.value)});},
  weekday:function(e){if(this.data.busy||(this.data.draft.id&&this.data.draft.scope!=='series'))return;const value=Number(e.currentTarget.dataset.value),values=this.data.draft.recurrence.weekdays||[];this.setData({'draft.recurrence.weekdays':values.includes(value)?values.filter(item=>item!==value):values.concat(value)});this.decorate();},
  endMode:function(e){this.setData({endMode:Number(e.detail.value)});},
  reminder:function(e){this.setData({reminderIndex:Number(e.detail.value)});},
  scope:function(e){
    const scopeIndex=Number(e.detail.value),scope=scopes[scopeIndex];
    if(this.data.busy||this.data.loading||this.data.saved||!scope||!this._scopeDrafts)return;
    const next=view.switchScopeDraft(this._scopeDrafts,this.data.draft,scope,{endMode:['none','until','count'][this.data.endMode],reminder:reminders[this.data.reminderIndex],autoEndDate:Boolean(this._autoEndDate)});
    this._scopeDrafts=next.drafts;
    this._autoEndDate=Boolean(next.ui.autoEndDate);
    this.setData({scopeIndex,draft:next.draft,endMode:['none','until','count'].indexOf(next.ui.endMode),reminderIndex:Math.max(0,reminders.indexOf(next.ui.reminder)),frequencyIndex:frequencies.indexOf(next.draft.recurrence.frequency)});
    this.decorate();
  },
  targets:function(e){this.setData({'draft.targets':e.detail.value});},
  picker:function(e){this.setData({pickerVisible:e.detail.visible});},
  back:function(){if(!this.data.busy)this.triggerEvent('cancel');},
  async save(){
    if(this._visible===false||this._writeInFlight||this._confirmingSave||this.data.busy||this.data.loading||this.data.saved||this.data.failed)return;
    if(this.data.readonly)return showActionIssue('forbidden');
    const rule=this.data.draft.recurrence;
    if(!this.data.sourceKind && rule.frequency!=='none' && (!this.data.draft.id || this.data.draft.scope==='series')){
      const badUntil=this.data.endMode===1 && (!rule.until || rule.until<this.data.draft.startDate);
      const badCount=this.data.endMode===2 && (!Number.isInteger(rule.count) || rule.count<1 || rule.count>1000);
      if(badUntil || badCount)return appToast.showModal({title:feedback.incompleteTitle,content:copy.invalidSchedule,showCancel:false});
      if(this.data.endMode===1 && view.noMatchingWeekday(this.data.draft)){
        return appToast.showModal({title:feedback.incompleteTitle,content:copy.noMatchingWeekday,showCancel:false});
      }
    }
    if (this.data.sourceKind || this.data.draft.visibility === 'organization') {
      const targets = this.data.draft.targets || [];
      const empty = targets.findIndex(clause => clause.type === 'people' && !(clause.personIds || []).length);
      if (empty !== -1) {
        const content = targets.length > 1
          ? authorization.dimensionLabel(authorization.alternativeGroup(empty + 1), copy.participantPeopleEmpty)
          : copy.participantPeopleEmpty;
        return appToast.showModal({ title: copy.participants, content, showCancel: false });
      }
      if (targets.some(clause => clause.type === 'scope' && !clause.sameNature && !(clause.natureIds || []).length)) {
        return appToast.showModal({ title: feedback.incompleteTitle, content: relations.selectNatureRequired, showCancel: false });
      }
    }
    if(orgSession.getSnapshot().contextId!==this._context){this._loaded=false;this.load();return;}
    const source = this.data.draft;
    if (this._legacyNatureEdit && (this.data.sourceKind || source.visibility === 'organization')) {
      const request = orgSession.beginRequest(this, 'calendarSave');
      const targets = JSON.stringify(source.targets);
      const clauses = (source.targets || []).filter(clause => clause.type === 'scope');
      const labels = (this.data.metadata.natures || []).filter(item => clauses.some(clause => (clause.natureIds || []).includes(item.id))).map(item => item.name);
      if (clauses.some(clause => clause.sameNature)) labels.push(relations.calendarSameNatureSummary);
      const confirmation = {};
      this._confirmingSave = confirmation;
      try {
        const result = await appToast.showModal({ title: relations.legacyScopeChangeTitle,
          content: relations.legacyScopeChangeHelp(labels), confirmText: relations.confirmScopeChange, cancelText: copy.cancel });
        if (!result.confirm || !this._visible || this._disposed || !orgSession.isRequestCurrent(this, request) ||
            this.data.readonly || this.data.loading || this.data.failed || this.data.saved || this.data.busy ||
            this.data.draft !== source || JSON.stringify(source.targets) !== targets) return;
      } finally {
        if (this._confirmingSave === confirmation) this._confirmingSave = null;
      }
    }
    const write={contextId:orgSession.getSnapshot().contextId};
    const current=()=>this._writeInFlight===write&&!this._disposed&&write.contextId===orgSession.getSnapshot().contextId;
    this._writeInFlight=write;
    this.setData({busy:true,notice:''});
    try{
      const body=JSON.parse(JSON.stringify(this.data.draft));
      if(this.data.sourceKind){body.sourceKind=this.data.sourceKind;body.sourceId=this._options.sourceId;}
      else{const reminder=reminders[this.data.reminderIndex];body.reminders=reminder<0?[]:[reminder];if(this.data.endMode!==1)delete body.recurrence.until;if(this.data.endMode!==2)delete body.recurrence.count;if(body.recurrence.frequency!=='weekly')body.recurrence.weekdays=[];}
      if(!this.data.sourceKind&&!body.id){const payload=JSON.stringify(body);if(payload!==this._lastPayload){this._lastPayload=payload;this._requestId='calendar-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}body.clientRequestId=this._requestId;}
      const result=await callFunction({name:this.data.sourceKind?'saveCalendarParticipants':'saveCalendarEvent',data:body});
      if(!current())return;
      if(result.status!=='success')throw new Error(result.message||copy.operationFailed);
      this.setData({saved:true,busy:false});if(this._visible)this.triggerEvent('saved',{id:result.id,date:this.data.draft.startDate});
    }catch(error){if(current())this.setData({notice:error.message||copy.operationFailed});}
    finally{
      if(current()){
        this._writeInFlight=null;
        this.setData({busy:false});
      }
    }
  }
  }
});
