'use strict';

/**
 * 人事模板编辑器。
 *
 * 只负责呈现与交互：表单数据、语言资源由页面传下来，每一次改动都用
 * 一个 action 事件交回页面处理，避免把保存、校验、排序逻辑复制到组件里。
 * 拖动排序在组件内部完成（虚影与插入位置都在组件里），松手时只上报起止位置。
 */
const p=require('../../../../../../../../../utils/dialogFocus');
const q='#kb-hrTemplate';

function rowInsertionIndex(d,f){
const index=d.findIndex(h=>f<h.top+h.height/2);
return index<0?d.length:index;
}

function dragGhostTop(a){
const n=a.ghostHeight||0;
const v=a.fingerOffset||0;

const top=a.touchY-(n&&v>n?n/2:v);
const c=a.viewport;
return c?Math.max(c.top,Math.min(c.bottom-n,top)):top;
}

Component({
behaviors:[require('../../../../../../../../../utils/operationEvents').use('!cancelReveal emit endRowDrag moveRowDrag noop onDragEnd onDragMove onEditorLineChange onFieldInput onTemplateInput queryRects resetRowDrag revealField scrollEditorTo startRowDrag'),p.dialogFocusBehavior],
options:{
styleIsolation:'apply-shared',
multipleSlots:false
},

properties:{
form:{type:Object,value:null},
localeCopy:{type:Object,value:{}},
hrTemplateCopy:{type:Object,value:{}},
editModeOptions:{type:Array,value:[]},
fieldTypeOptions:{type:Array,value:[]},
numberRuleOptions:{type:Array,value:[]},
dirty:{type:Boolean,value:false},
formError:{type:String,value:''},
saving:{type:Boolean,value:false},
importing:{type:Boolean,value:false}
},

data:{
dragIndex:-1,
dragInsertIndex:-1,
optionDragFieldIndex:-1,
optionDragIndex:-1,
ghostVisible:false,
ghostTop:0,
ghostLeft:0,
ghostWidth:0,
ghostLabel:''
},

lifetimes:{
detached(){
this._drag=null;
this._revealRequest=null;
}
},

pageLifetimes:{
hide(){
this._revealRequest=null;
if(this._drag)this.endRowDrag(true);
}
},

methods:{
noop(){},

scrollEditorTo(C){
const top=Math.max(0,Math.round(C));
const D=this.data.dialogFieldScroll&&this.data.dialogFieldScroll.hrTemplate;
this.setData({'dialogFieldScroll.hrTemplate':D===top?top+0.1:top});
},


revealField(w){
const x=this._revealRequest={};
p.stop(this);
wx.nextTick(()=>{
if(x!==this._revealRequest||this._drag)return;
if(!w){
this.scrollEditorTo(0);
return;
}
const r=this.createSelectorQuery();
r.select(q).fields({rect:true,scrollOffset:true});
r.selectAll('.hr-template-field-item').boundingClientRect();
r.exec(([body,rows])=>{
if(x!==this._revealRequest||this._drag|| !body|| !rows)return;
const row=rows.find(s=>s.id==='hr-template-field-'+w);
if(row)this.scrollEditorTo((body.scrollTop||0)+row.top-body.top-6);
});
});
},

cancelReveal(){
this._revealRequest=null;
},

emit(action,E){
this.triggerEvent('action',Object.assign({action},E||{}));
},

onTemplateInput(e){
this.emit('template-input',{field:String(e.currentTarget.dataset.field||''),value:e.detail.value});
},


onEditorLineChange(e){
if(!this._drag)this.onDialogFieldLineChange(e);
},

onEditModeChange(e){
this.emit('edit-mode-change',{value:Number(e.detail.value)});
},

onFieldInput(e){
this.emit('field-input',{
index:Number(e.currentTarget.dataset.index),
field:String(e.currentTarget.dataset.field||''),
value:e.detail.value
});
},

onFieldTypeChange(e){
this.emit('field-type-change',{index:Number(e.currentTarget.dataset.index),value:Number(e.detail.value)});
},

onFieldRequiredChange(e){
this.emit('field-required-change',{
index:Number(e.currentTarget.dataset.index),
value:e.detail.value
});
},

onNumberRuleChange(e){
this.emit('number-rule-change',{index:Number(e.currentTarget.dataset.index),value:Number(e.detail.value)});
},

onFieldAllowDecimalChange(e){
this.emit('field-decimal-change',{
index:Number(e.currentTarget.dataset.index),
value:e.detail.value
});
},

onToggleField(e){
this.emit('toggle-field',{fieldId:String(e.currentTarget.dataset.fieldId||'')});
},

onMoveField(e){
this.emit('move-field',{
index:Number(e.currentTarget.dataset.index),
dir:Number(e.currentTarget.dataset.dir)
});
},

onRemoveField(e){
this.emit('remove-field',{index:Number(e.currentTarget.dataset.index)});
},

onRemoveOption(e){
this.emit('remove-option',{
index:Number(e.currentTarget.dataset.index),
optionIndex:Number(e.currentTarget.dataset.optionIndex)
});
},

onDedupeOptions(e){
this.emit('dedupe-options',{index:Number(e.currentTarget.dataset.index)});
},

/** 选项：上移 / 下移一格。 */
onMoveOption(e){
this.emit('option-move',{
index:Number(e.currentTarget.dataset.index),
optionIndex:Number(e.currentTarget.dataset.optionIndex),
dir:Number(e.currentTarget.dataset.dir)
});
},

onToggleOptionsExpand(e){
this.emit('option-toggle-expand',{index:Number(e.currentTarget.dataset.index)});
},

onAddField(){
this.emit('add-field');
},

onImportFields(){
this.emit('import-fields');
},

onSave(){
this.emit('save');
},

onCancel(){
this.emit('cancel');
},

/**
     * 通用行拖动：资料项行与选项行共用一套手势。
     * 手柄自己拦住触摸，所以拖动期间页面不跟手滚动；手指到边缘时再程序化翻页。
     */
startRowDrag(b){
if(this._drag|| !Number.isFinite(b.touchY))return;
const f=b.touchY;
this.cancelReveal();
p.stop(this);
const a=this._drag=Object.assign({},b,{fields:this.data.form.fields});
this._dragLastFrame=0;
this.createSelectorQuery().select(q).boundingClientRect(body=>{
if(this._drag===a)a.viewport=body;
}).exec();
this.setData({
dragIndex:b.kind==='field'?b.index:-1,
optionDragFieldIndex:b.kind==='option'?b.fieldIndex:-1,
optionDragIndex:b.kind==='option'?b.index:-1,
dragInsertIndex:b.visibleIndex,
ghostVisible:false,
ghostLabel:String(b.label==null?'':b.label)
});
this.queryRects(b.selector,(d)=>{
const h=d[b.visibleIndex];
if(a.ending|| !h)return;
a.fingerOffset=Math.max(0,f-h.top);
this.setData({
ghostVisible:true,
ghostTop:dragGhostTop(a),
ghostLeft:h.left,
ghostWidth:h.width
},()=>{
if(this._drag!==a||a.ending)return;
this.createSelectorQuery().select('.hr-field-drag-ghost').boundingClientRect(t=>{
if(this._drag!==a||a.ending|| !t|| !t.height)return;
a.ghostHeight=t.height;
const ghostTop=dragGhostTop(a);
if(ghostTop!==this.data.ghostTop)this.setData({ghostTop});
}).exec();
});
});
},

queryRects(F,G){
const a=this._drag;
this.createSelectorQuery().selectAll(F).boundingClientRect((d)=>{
if(a!==this._drag)return;
G((d||[]).filter((h)=>{
if(!this._drag.filterKey)return true;
return String(h.dataset&&h.dataset[this._drag.filterKey])===String(this._drag.filterValue);
}));
}).exec();
},

moveRowDrag(e){
const a=this._drag;
if(!a||a.ending)return;
const g=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!g|| !Number.isFinite(g.clientY))return;
const f=g.clientY;
a.touchY=f;
const now=Date.now();
if(this._dragLastFrame&&now-this._dragLastFrame<33)return;
this._dragLastFrame=now;

const c=a.viewport;
if(c){
const i=Math.min(70,(c.bottom-c.top)*0.22);
let l=0;
if(f<c.top+i){
l= -Math.round(6*Math.min((c.top+i-f)/i,3));
}else if(f>c.bottom-i){
l=Math.round(6*Math.min((f-c.bottom+i)/i,3));
}
if(l){
this.createSelectorQuery().select(q).scrollOffset((y)=>{
if(this._drag!==a||a.ending|| !y)return;

if(l<0?a.touchY>=c.top+i:a.touchY<=c.bottom-i)return;
this.scrollEditorTo(Number(y.scrollTop||0)+l);
}).exec();
}
}

this.queryRects(a.selector,(d)=>{
if(a.ending|| !d.length)return;
const k=rowInsertionIndex(d,a.touchY);
const ghostTop=dragGhostTop(a);
const o={};
if(k!==this.data.dragInsertIndex)o.dragInsertIndex=k;
if(ghostTop!==this.data.ghostTop)o.ghostTop=ghostTop;
if(Object.keys(o).length)this.setData(o);
});
},

endRowDrag(z,f){
const a=this._drag;
if(!a||(a.ending&& !z))return;
if(z){
this.resetRowDrag();
return;
}

a.ending=true;
if(Number.isFinite(f))a.touchY=f;
this.queryRects(a.selector,d=>{
this.resetRowDrag();
const j=this.data.form&&this.data.form.fields;
if(j!==a.fields|| !d[a.visibleIndex])return;
const k=rowInsertionIndex(d,a.touchY);
const toIndex=k>a.visibleIndex?k-1:k;
if(toIndex===a.visibleIndex)return;
if(a.kind==='field'){
this.emit('field-drop',{fromIndex:a.index,toIndex,fieldId:a.fieldId});
}else{
this.emit('option-drop',{index:a.fieldIndex,fromIndex:a.index,toIndex});
}
});
},

resetRowDrag(){
this._drag=null;
this.setData({
dragIndex:-1,
optionDragFieldIndex:-1,
optionDragIndex:-1,
dragInsertIndex:-1,
ghostVisible:false,
ghostLabel:''
});
},

/** 资料项行：长按排序。 */
onHandleLongPress(e){
const index=Number(e.currentTarget.dataset.index);
const j=(this.data.form&&this.data.form.fields)||[];
if(Number.isNaN(index)|| !j[index])return;
const g=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
this.startRowDrag({
kind:'field',
selector:'.hr-template-field-item',
index,
visibleIndex:index,
fieldId:String(j[index].id),
label:j[index].label,
touchY:g&&g.clientY
});
},

/** 选项行：长按排序（只在展开全部时提供手柄）。 */
onOptionHandleLongPress(e){
const fieldIndex=Number(e.currentTarget.dataset.index);
const u=Number(e.currentTarget.dataset.optionIndex);
const j=(this.data.form&&this.data.form.fields)||[];
const A=j[fieldIndex];
if(!A||Number.isNaN(u))return;
const B=A.optionsViewList||[];
const visibleIndex=B.findIndex((s)=>Number(s.index)===u);
if(visibleIndex<0)return;
const g=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
this.startRowDrag({
kind:'option',
selector:'.hr-template-option-row',
index:u,
fieldIndex,
visibleIndex,
filterKey:'fieldIndex',
filterValue:fieldIndex,
label:B[visibleIndex].text,
touchY:g&&g.clientY
});
},

onDragMove(e){
this.moveRowDrag(e);
},

onDragEnd(m){
const g=m&&m.changedTouches&&m.changedTouches[0];
this.endRowDrag(m&&m.type==='touchcancel',g&&g.clientY);
}
}
});
