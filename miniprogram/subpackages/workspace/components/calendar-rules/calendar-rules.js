'use strict';
const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const showActionIssue = require('../../package-resources/utils/actionFeedback');
const appToast = require('../../../../utils/appToast');
const {getNavigationBarMetrics}=require('../../../../utils/navigationBarMetrics');
const copy=require('../../../../locales/zh-CN/calendar');
const authorization = require('../../../../locales/zh-CN/authorization');
const controls=require('../../package-resources/locales/zh-CN/controlLayout');
const relations=require('../../../../locales/zh-CN/identityNatureRelations');
const common=require('../../../../locales/zh-CN/common');
const {callFunction,getErrorText}=require('../../../../utils/api');
const feedback = require('../../../../locales/zh-CN/requestFeedback');
const orgSession=require('../../../../utils/orgSession');
const ruleAllows = (page, id, action) => page.data.rules.some(rule => rule.id === id && rule[action]);
const canSaveDraft = (page, draft) => draft.id ? ruleAllows(page, draft.id, 'canUpdate') : page.data.canCreate;
function showRuleFailure(result) {
  if (result && (result.silent || result.status === 'org_context_required' || result.status === 'request_cancelled')) return;
  const code = result && (result.code || result.status);
  const text = getErrorText(result, code && !['unrecognized_response', 'error'].includes(code) ? feedback.writeRejected : undefined);
  if (text === feedback.writeResultUnknown || text === feedback.unsupportedResult) return showActionIssue('unknown');
  if (text === feedback.forbidden) return showActionIssue('forbidden');
  if (!text || text === feedback.writeRejected) return showActionIssue('rejected');
  appToast.showModal({ title: feedback.incompleteTitle, content: text, showCancel: false });
}
Component({
  behaviors: [require('../../../../utils/operationEvents').use('action askDelete close closeEditor create duplicate edit enabled load remove save select toggle'), pageKeyboardBehavior],
  options:{styleIsolation:'apply-shared'},
  properties:{options:{type:Object,value:{}}},
  lifetimes:{attached:function(){this.initialize(this.properties.options);this.resume();},detached:function(){this.dispose();}},
  pageLifetimes:{show:function(){if(!this._visible)this.resume();},hide:function(){this.suspend();}},
  observers:{
    'draft,busy':function(){this.triggerEvent('statechange',{locked:Boolean(this.data.draft||this.data.busy),busy:Boolean(this.data.busy)});},
    'pickerVisible,confirmation':function(){this.triggerEvent('dialogchange',{visible:Boolean(this.data.pickerVisible||this.data.confirmation)});}
  },
  data:{copy,common,navTopPx:0,selectedText:'',navigationTitle:copy.ruleManage+' - '+common.brandName,loading:false,busy:false,failed:false,saved:false,notice:'',metadata:{},rules:[],canCreate:false,hasDeletableRules:false,draft:null,pickerVisible:false,confirmation:false,selected:[],selectedNames:[],actions:[{key:'assign',label:copy.assign},{key:'update',label:copy.update},{key:'cancel',label:copy.cancelAction}]},
  methods:{
  initialize:function(options){this._copyId=options&&options.copyKind==='calendar.rules'&&/^[A-Za-z0-9_-]{1,64}$/.test(options.copyId||'')?options.copyId:'';this.setData({navTopPx:getNavigationBarMetrics().totalHeight});},
  onResize:function(){this.setData({navTopPx:getNavigationBarMetrics().totalHeight});},
  resume:function(){
    const contextChange=orgSession.consume(this);
    this._visible=true;
    if(contextChange.changed){
      orgSession.invalidateRequests(this);
      // 旧岗位请求可在切回同一岗位后返回，不允许再解锁或清除当前草稿。
      this._writeInFlight=null;
      this._pending=null;
      this._copyId='';
      this.setData({draft:null,metadata:{},rules:[],busy:false,saved:false,canCreate:false,hasDeletableRules:false,selected:[],selectedText:'',selectedNames:[]});
    }
    if(!this.data.draft&&!this.data.busy)this.load();
  },
  suspend:function(){this._visible=false;orgSession.invalidateRequests(this);this.setData({confirmation:false,pickerVisible:false});},
  dispose:function(){this._disposed=true;this._visible=false;orgSession.invalidateRequests(this);},
  async load(){
    if(this.data.draft)return;
    const request=orgSession.beginRequest(this,'rules');this.setData({loading:true,failed:false,notice:''});
    try{
      const result=await callFunction({name:'getCalendarRules',data:{}});
      if(!this._visible||!orgSession.isRequestCurrent(this,request))return;
      if(result.status!=='success')throw result;
      const rules=result.rules.map(rule=>Object.assign({},rule,{selected:false,canUpdate:rule.canUpdate!==false,canDelete:rule.canDelete!==false}));
      this.setData({metadata:result,rules,canCreate:result.canCreate!==false,hasDeletableRules:rules.some(rule=>rule.canDelete),selected:[],selectedText:'',selectedNames:[],loading:false,draft:null,saved:false});
      if(this._copyId){const id=this._copyId;this._copyId='';this.triggerEvent('entryconsumed');this.edit({currentTarget:{dataset:{id}}});}
    }catch(error){if(this._visible&&orgSession.isRequestCurrent(this,request))this.setData({loading:false,failed:true,notice:getErrorText(error,feedback.readFailed)});}
  },
  create:function(){
    if(this.data.busy||this.data.loading||this.data.failed)return;
    if(!this.data.canCreate)return showActionIssue('forbidden');
    this._legacyNatureEdit=false;
    this.setDraft({name:'',enabled:true,audience:[{type:'people',personIds:[]}],targets:[{type:'self'}],actions:['assign']});
  },
  setDraft:function(draft){
    const opening=!this.data.draft;
    const actions=this.data.actions.map(action=>Object.assign({},action,{selected:draft.actions.includes(action.key)}));
    this.setData({draft,actions,saved:false},()=>{
      // 从长列表尾部进入时只定位一次，切换操作选项不打断当前阅读位置。
      if(!opening||!this._visible||this.data.draft!==draft||!this.createSelectorQuery)return;
      this.createSelectorQuery().select('#calendar-rule-editor').boundingClientRect().selectViewport().scrollOffset().exec(result=>{
        if(!this._visible||this.data.draft!==draft||!result[0]||!result[1])return;
        const top=result[0].top-getNavigationBarMetrics().totalHeight;
        if(top<0)wx.pageScrollTo({scrollTop:Math.max(0,result[1].scrollTop+top),duration:200});
      });
    });
  },
  edit:function(e){this.openRuleDraft(e.currentTarget.dataset.id,false);},
  duplicate:function(e){this.openRuleDraft(e.currentTarget.dataset.id,true);},
  openRuleDraft(id, duplicate){
    if(this.data.busy||this.data.loading||this.data.failed)return;
    const rule=this.data.rules.find(item=>item.id===id);
    if(!rule)return showActionIssue('changed');
    if(duplicate ? !this.data.canCreate : !rule.canUpdate)return showActionIssue('forbidden');
    const draft=JSON.parse(JSON.stringify(rule));
    this._legacyNatureEdit=rule.audience.concat(rule.targets).some(clause=>clause.type==='scope'&&clause.natureIds==null&&!clause.sameNature);
    if(duplicate){delete draft.id;delete draft.version;}
    this.setDraft(draft);
  },
  closeEditor:function(){if(!this.data.busy)this.setData({draft:null});},
  name:function(e){this.setData({'draft.name':e.detail.value});},
  enabled:function(e){this.setData({'draft.enabled':Boolean(e.detail.value)});},
  conditions:function(e){const key=e.currentTarget.dataset.key;if(['audience','targets'].includes(key))this.setData({['draft.'+key]:e.detail.value});},
  picker:function(e){this.setData({pickerVisible:e.detail.visible});},
  action:function(e){if(this.data.busy||this.data.saved)return;const key=e.currentTarget.dataset.key,values=this.data.draft.actions;this.setDraft(Object.assign({},this.data.draft,{actions:values.includes(key)?values.filter(value=>value!==key):values.concat(key)}));},
  select:function(e){const id=e.currentTarget.dataset.id;if(this.data.busy||this.data.loading||this.data.failed)return;if(!ruleAllows(this,id,'canDelete'))return showActionIssue('changed');const selected=this.data.selected.includes(id)?this.data.selected.filter(value=>value!==id):this.data.selected.concat(id);this.setData({selected,selectedText:selected.length?controls.selectedItems(selected.length):'',rules:this.data.rules.map(rule=>Object.assign({},rule,{selected:selected.includes(rule.id)}))});},
  askDelete:function(){
    if(this.data.busy||this.data.loading||this.data.failed||!this.data.selected.length)return;
    const rules=this.data.rules.filter(rule=>rule.canDelete&&this.data.selected.includes(rule.id));
    if(rules.length!==this.data.selected.length)return showActionIssue('changed');
    this._pending=rules.map(rule=>({id:rule.id,version:rule.version}));
    this.setData({confirmation:true,selectedNames:rules.map(rule=>rule.name)});
  },
  close:function(){if(!this.data.busy)this.setData({confirmation:false});},
  noop:function(){},
  async save(){
    if(this._visible===false||this.data.busy||this.data.loading||this.data.saved||this.data.failed||!this.data.draft)return;
    if(!canSaveDraft(this,this.data.draft))return showActionIssue('forbidden');
    const snapshot=orgSession.getSnapshot();
    for (const key of ['audience', 'targets']) {
      const groups = this.data.draft[key];
      const empty = groups.findIndex(clause => clause.type === 'people' && !(clause.personIds || []).length);
      if (empty !== -1) {
        const content = groups.length > 1
          ? authorization.dimensionLabel(authorization.alternativeGroup(empty + 1), copy.participantPeopleEmpty)
          : copy.participantPeopleEmpty;
        return appToast.showModal({ title: copy[key], content, showCancel: false });
      }
    }
    if(['audience','targets'].some(key=>this.data.draft[key].some(clause=>clause.type==='scope'&&!(clause.natureIds||[]).length&&!clause.sameNature))){
      return appToast.showModal({title:feedback.incompleteTitle,content:relations.selectNatureRequired,showCancel:false});
    }
    const source=this.data.draft;
    if(this._legacyNatureEdit){const clauses=source.audience.concat(source.targets).filter(clause=>clause.type==='scope');const labels=(this.data.metadata.natures||[]).filter(item=>clauses.some(clause=>(clause.natureIds||[]).includes(item.id))).map(item=>item.name);if(clauses.some(clause=>clause.sameNature))labels.push(relations.calendarSameNatureSummary);const result=await appToast.showModal({title:relations.legacyScopeChangeTitle,content:relations.legacyScopeChangeHelp(labels),confirmText:relations.confirmScopeChange,cancelText:copy.cancel});if(!result.confirm||this.data.draft!==source)return;}
    if(this._visible===false||!orgSession.isCurrent(snapshot))return;
    if(!canSaveDraft(this,source))return showActionIssue('forbidden');
    await this.write('saveCalendarRule',source);
  },
  async toggle(e){
    if(this.data.busy||this.data.loading||this.data.failed)return;
    const rule=this.data.rules.find(item=>item.id===e.currentTarget.dataset.id);
    if(!rule)return showActionIssue('changed');
    if(!rule.canUpdate)return showActionIssue('forbidden');
    await this.write('batchCalendarRules',{action:rule.enabled?'disable':'enable',rules:[{id:rule.id,version:rule.version}]});
  },
  async remove(){
    if(this.data.busy||this.data.loading||this.data.failed||!this.data.confirmation)return;
    if(!this._pending||!this._pending.length||!this._pending.every(rule=>ruleAllows(this,rule.id,'canDelete'))){
      this.setData({confirmation:false});
      return showActionIssue('changed');
    }
    await this.write('batchCalendarRules',{action:'delete',rules:this._pending});
  },
  async write(name,data){
    if(this._writeInFlight)return;
    const write={contextId:orgSession.getSnapshot().contextId};
    const current=()=>this._writeInFlight===write&&!this._disposed&&write.contextId===orgSession.getSnapshot().contextId;
    this._writeInFlight=write;
    this.setData({busy:true,notice:''});
    try{
      const result=await callFunction({name,data});
      if(!current())return;
      if(result.status!=='success'){
        if(this._visible)showRuleFailure(result);
        return;
      }
      this.setData({saved:true,draft:null,confirmation:false,busy:false});
      if(this._visible)await this.load();
    }catch(error){if(this._visible&&current())showRuleFailure(error);}
    finally{
      if(current()){
        this._writeInFlight=null;
        this.setData({busy:false});
      }
    }
  }
  }
});
