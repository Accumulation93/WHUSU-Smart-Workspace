'use strict';
const { pageKeyboardBehavior } = require('../../../../utils/pageKeyboard');
const {getNavigationBarMetrics}=require('../../../../utils/navigationBarMetrics');
const copy=require('../../../../locales/zh-CN/calendar');
const noMatchingResults=require('../../../../locales/zh-CN/home').text.noMatchingResults;
const common=require('../../../../locales/zh-CN/common');
const view=require('../../package-resources/utils/calendarView');
const insightCopy=require('../../../../locales/zh-CN/workspaceInsights');
const {buildInsights}=require('../../../../utils/workspaceInsights');
const {hasMonthEvents,monthInsights}=require('../../package-resources/utils/directoryInsights');
const time=require('../../../../utils/dateTime');
const timeCopy=require('../../../../locales/zh-CN/time');
const messageCopy=require('../../../../locales/zh-CN/messageFacts');
const {callFunction,createResultError,getErrorText}=require('../../../../utils/api');
const orgSession=require('../../../../utils/orgSession');
const eventBus=require('../../../../utils/eventBus');
function calendarKey(data,selected){
  return [selected,data.mode,data.managed,data.metadata.timezoneOffset].join(':');
}
function calendarInsights(cells,selection){
  return selection?monthInsights(cells,selection,insightCopy,copy,buildInsights):null;
}
function monthlyCell(day){
  // 每格只传日期和图形数据。完整日程留在当前页面，点选后只发送当天的卡片。
  if(!day.items.length)return day;
  const {date,label,today,selected,outside,markerWidth,accessibleLabel}=day;
  return {date,label,today,selected,outside,markerWidth,accessibleLabel};
}
Page({
  behaviors: [require('../../../../utils/operationEvents').use('closeEditor create dateChange load navigate onLoad open retryRead selectDay setMode switchTab today'), pageKeyboardBehavior],
  data:{copy,common,insightTitle:insightCopy.calendar.title,insights:null,navTopPx:0,navigationTitle:copy.title+' - '+common.brandName,loading:false,notice:'',selected:'',mode:'month',modes:['month','week','day','list'],query:'',source:'',sourceIndex:0,sources:['','manual','venue_booking','venue_activity'],sourceLabels:[copy.allSources,copy.manual,copy.venue_booking,copy.venue_activity],managed:false,metadata:{permissions:{},timezoneOffset:480},days:[],items:[],visibleItems:[]},
  onLoad:function(options){
    this._entryOptions=options||{};
    const {area,selected,date,mode}=this._entryOptions;
    const pending=['management','rules','edit','detail'].includes(area);
    this._weekAim=mode==='week'&&{};
    this.setData({
      activeTab:pending?'':area==='system'?'system':'calendar',
      editorOptions:null,detailOptions:null,panelLocked:false,panelBusy:false,panelDialog:false,rulesOptions:{},
      navTopPx:getNavigationBarMetrics().totalHeight,selected:selected||date||time.formatAbsoluteDate(new Date()),
      mode:this.data.modes.includes(mode)?mode:'month'
    });
    this._contextChanged=()=>{if(orgSession.consume(this).changed){this._entryOptions=null;this.clear();if(this._visible)this.load();}};
    eventBus.on('auth:contextChanged',this._contextChanged);eventBus.on('auth:selectionChanged',this._contextChanged);eventBus.on('org:changed',this._contextChanged);
  },
  onResize:function(){this.setData({navTopPx:getNavigationBarMetrics().totalHeight});},
  onShow:function(){if(orgSession.consume(this).changed){this._entryOptions=null;this.clear();}this._visible=true;this.load();},
  onHide:function(){this._visible=false;orgSession.invalidateRequests(this);if(this.data.loading)this.setData({loading:false});},
  onUnload:function(){this._visible=false;this.clear();eventBus.off('auth:contextChanged',this._contextChanged);eventBus.off('auth:selectionChanged',this._contextChanged);eventBus.off('org:changed',this._contextChanged);},
  clear:function(){orgSession.invalidateRequests(this);this._items=[];this._listKey=null;this._monthDays=null;this._listRequest=null;this.setData({items:[],visibleItems:[],days:[],monthSummary:null,insights:null,notice:'',loading:false,listReady:false,managed:false,activeTab:'calendar',editorOptions:null,detailOptions:null,rulesOptions:{},panelLocked:false,panelBusy:false,panelDialog:false,metadata:{permissions:{},timezoneOffset:480}});},
  async load({refreshNotice}={}){
    const request=orgSession.beginRequest(this,'calendar');const current=()=>this._visible&&orgSession.isRequestCurrent(this,request);
    this._listRequest=null;
    const loading={loading:true,notice:'',listReady:false,insights:null};
    if(this.data.activeTab==='calendar'&&!this.data.editorOptions&&(refreshNotice||this._listKey!==calendarKey(this.data,this.data.selected))){
      this._items=[];
      this.render(loading);
    }else this.setData(loading);
    try{
      const config=await callFunction({name:'getCalendarConfiguration',data:{}});if(!current())return;
      if(config.status!=='success')throw createResultError(config,copy.operationFailed);
      // 直达参数只消费一次。权限和目标面板一起提交，避免中途呈现普通日历。
      const entry=this._entryOptions;
      this._entryOptions=null;
      const permissions=config.permissions||{};
      const patch={metadata:config,activeTab:this.data.activeTab||'calendar'};
      if(this.data.managed&&!permissions.manage){this._items=[];Object.assign(patch,{managed:false,items:[],visibleItems:[],days:[]});}
      if(entry&&(entry.area==='management'||entry.area==='rules')&&permissions.rules){
        patch.activeTab='rules';patch.rulesOptions=entry;
      }
      if(patch.activeTab==='rules'&&!permissions.rules)Object.assign(patch,{activeTab:'calendar',rulesOptions:{},panelLocked:false,panelBusy:false,panelDialog:false});
      if(entry&&entry.area==='edit')patch.editorOptions=entry;
      if(entry&&entry.area==='detail')patch.detailOptions=entry;
      patch.loading=patch.activeTab==='calendar'&&!patch.editorOptions&&!this.data.editorOptions;
      this.setData(patch);
      if(!patch.loading)return;
      const range=view.period(this.data.selected,this.data.mode,config.timezoneOffset);
      const result=await callFunction({name:'getCalendar',data:Object.assign({},range,{managed:this.data.managed})});if(!current())return;
      if(result.status!=='success')throw createResultError(result,copy.operationFailed);
      this._items=result.items.map(item=>Object.assign({},item,{key:item.id+':'+item.occurrenceDate,timeText:view.timeText(item,config.timezoneOffset,time,timeCopy,messageCopy)}));
      this._listKey=calendarKey(this.data,this.data.selected);
      this._listRequest=request;
      this._timeConfig=JSON.stringify(time.getSystemTimezoneConfig());
      this.render({loading:false,listReady:true});
    }catch(error){if(current()){
      if(['authorization_forbidden','forbidden'].includes(error.code||error.status))this.clear();
      this.setData({loading:false,notice:refreshNotice||getErrorText(error,copy.operationFailed),refreshNotice:refreshNotice||''});
    }}
  },
  retryRead:function(){return this.load({refreshNotice:this.data.refreshNotice});},
  onInsightChange(e){
    const d=this.data;
    if(!this._visible||!d.listReady||!d.hasMonthEvents||!this._monthDays||!orgSession.isRequestCurrent(this,this._listRequest))return;
    this.setData({insights:calendarInsights(this._monthDays,e.detail.value)});
  },
  render:function(patch={}){
    const {mode,selected,metadata,query:keyword,source}=Object.assign({},this.data,patch);
    const query=keyword.trim().toLowerCase();
    const items=(this._items||[]).filter(item=>(!source||item.sourceKind===source)&&[item.title,item.location].join(' ').toLowerCase().includes(query));
    const dates=mode==='list'?[]:view.days(selected,mode,metadata.timezoneOffset,items,time.formatAbsoluteDate(new Date()));
    const month=mode==='month'?view.monthGrid(dates,selected,copy):null;
    this._monthDays=month?month.cells:null;
    patch.hasMonthEvents=!!month&&hasMonthEvents(month.cells);
    if(this.data.insights)patch.insights=patch.hasMonthEvents?calendarInsights(month.cells,this.data.insights.selection):null;
    const days=month?month.cells.map(monthlyCell):dates.map(day=>view.timeline(day,metadata.timezoneOffset));
    const day=month&&month.cells.find(item=>item.selected);
    const visibleItems=month?(day?day.items:[]):items;
    const emptyText=query||source ? noMatchingResults : copy.empty;
    this.applyDates(Object.assign({},patch,{days,visibleItems,emptyText,monthSummary:month?month.summary:null,
      shortDate:selected.slice(5),resultsHeading:mode==='list'?selected.slice(0,7):selected,scheduleCount:copy.scheduleCount.replace('{count}',String(visibleItems.length))}));
  },
  cancelWeekAim(){this._weekAim=null;},
  applyDates(patch){
    const aim=this._weekAim;
    if(!aim||patch&&patch.loading||!this.createSelectorQuery)return patch&&this.setData(patch);
    // 仅选日后量一次。用户先滑动、改选或离开时不再移动。
    const measure=()=>{
      if(aim!==this._weekAim)return;
      const q=this.createSelectorQuery();
      q.select('.calendar-timeline').fields({rect:true,scrollOffset:true});
      q.select('#week-'+this.data.selected).boundingClientRect();
      q.exec(([box,day])=>{
        if(aim!==this._weekAim)return;
        this.cancelWeekAim();
        if(!box||!day||!this._visible||this.data.activeTab!=='calendar'||this.data.editorOptions)return;
        const shift=day.left<box.left?day.left-box.left-8:day.right>box.right?day.right-box.right+8:0;
        if(!shift)return;
        const left=Math.max(0,Math.round(box.scrollLeft+shift));
        this.setData({weekLeft:left===this.data.weekLeft?left+0.1:left});
      });
    };
    if(patch)this.setData(patch,measure);
    else measure();
  },
  setMode:function(e){return this.pickDate(this.data.selected,e.currentTarget.dataset.mode);},
  dateChange:function(e){return this.pickDate(e.detail.value);},
  selectDay:function(e){if(this.data.mode==='month')return this.pickDate(e.currentTarget.dataset.date);},
  navigate:function(e){return this.pickDate(view.move(this.data.selected,this.data.mode,Number(e.currentTarget.dataset.amount)));},
  today:function(){return this.pickDate(time.formatAbsoluteDate(new Date()));},
  pickDate:function(selected,mode){
    const d=this.data,repeat=mode===d.mode;
    mode=mode||d.mode;
    if(!this._visible||d.activeTab!=='calendar'||d.editorOptions||d.detailOptions)return;
    if(d.loading&&d.mode===mode&&d.selected===selected)return;
    if(!repeat)this._weekAim=mode==='week'&&{};
    // 月历的相邻月份也有格子，但不属于当前月份。周视图则可跨月。
    const cells=mode==='month'?this._monthDays||[]:d.days;
    const index=cells.findIndex(day=>day.date===selected);
    const previous=cells.findIndex(day=>day.date===d.selected);
    const differentMonth=selected.slice(0,7)!==d.selected.slice(0,7);
    const outside=mode==='list'?differentMonth:index<0||previous<0||mode==='month'&&differentMonth;
    if(mode!==d.mode||outside||!d.listReady||d.loading||d.notice
      ||this._listKey!==calendarKey(d,d.selected)||!this._listRequest
      ||!orgSession.isRequestCurrent(this,this._listRequest)||this._timeConfig!==JSON.stringify(time.getSystemTimezoneConfig())){
      this.setData({selected,mode});
      return this.load();
    }
    this._listKey=calendarKey(d,selected);
    const today=time.formatAbsoluteDate(new Date());
    if(differentMonth||d.days.some(day=>day.today!==(day.date===today)))return this.render({selected});
    if(selected===d.selected)return repeat?undefined:this.applyDates();
    const patch={selected,shortDate:selected.slice(5)};
    if(mode!=='list'){
      patch.resultsHeading=selected;
      patch['days['+previous+'].selected']=false;
      patch['days['+index+'].selected']=true;
    }
    if(mode==='month'){
      patch.visibleItems=cells[index].items;
      patch.scheduleCount=copy.scheduleCount.replace('{count}',String(patch.visibleItems.length));
    }
    this.applyDates(patch);
  },
  search:function(e){this.render({query:e.detail.value});},
  setSource:function(e){const sourceIndex=Number(e.detail.value);this.render({sourceIndex,source:this.data.sources[sourceIndex]});},
  setManaged:function(e){const managed=Number(e.detail.value)===1;if(managed&&!this.data.metadata.permissions.manage)return;if(managed===this.data.managed)return;this._items=[];this.setData({managed,items:[],visibleItems:[],days:[],listReady:false});this.load();},
  create:function(){if(!this.data.loading)this.setData({editorOptions:{date:this.data.selected},panelDialog:false});},
  open:function(e){const {id,date}=e.currentTarget.dataset;this.setData({detailOptions:{id,date,selected:this.data.selected,mode:this.data.mode,managed:this.data.managed}});},
  closeDetail:function(){this.setData({detailOptions:null});},
  detailChanged:function(e){
    this.closeDetail();
    return this.load({refreshNotice:e&&e.detail&&e.detail.action==='leave'?copy.leftReadFailed:copy.cancelledReadFailed});
  },
  editDetail:function(e){this.setData({detailOptions:null,editorOptions:e.detail});},
  switchTab:function(e){
    const tab=e.currentTarget.dataset.tab;
    if(this.data.editorOptions||this.data.detailOptions||this.data.panelLocked||!['calendar','rules','system'].includes(tab)||tab===this.data.activeTab)return;
    if(tab==='rules'&&!this.data.metadata.permissions.rules)return;
    // 入口参数只决定首次打开的位置。手动切换后，下一次读取不能再把用户拉回原页签。
    this._entryOptions=null;
    orgSession.invalidateRequests(this);
    this.setData({activeTab:tab,rulesOptions:{},panelDialog:false,notice:'',loading:false});
    if(tab==='calendar')this.load();
  },
  panelState:function(e){this.setData({panelLocked:Boolean(e.detail.locked),panelBusy:Boolean(e.detail.busy)});},
  consumeRulesEntry:function(){this.setData({rulesOptions:{}});},
  panelDialog:function(e){this.setData({panelDialog:Boolean(e.detail.visible)});},
  closeEditor:function(e){
    this.setData({editorOptions:null,panelLocked:false,panelBusy:false,panelDialog:false});
    return this.load({refreshNotice:e&&e.type==='saved'?copy.savedReadFailed:''});
  },
  rules:function(){this.switchTab({currentTarget:{dataset:{tab:'rules'}}});},
  system:function(){this.switchTab({currentTarget:{dataset:{tab:'system'}}});}
});
