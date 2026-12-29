const appToast=require('../../../../../../../../utils/appToast');
const _0=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior');


const _1=require('./adminUtils');
const _2=require('../../../../../locales/zh-CN/scoringExtension');
const _3=require('../../../../../../../../locales/zh-CN/common');
const{revealScoringEditor}=require('./editorNavigation');
const{TEMPLATE_CSV_FIELDS,emptyTemplateForm,createEmptyQuestion,normalizeTemplateQuestionForForm,
applyTemplateQuestionScoreInput,moveItem}=_1;
const{chooseTableFile,buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');
const _4=require('../../../../../../../../utils/orgSession');

module.exports=Behavior({
methods:{
async loadTemplateList(){
const _5=_4.beginRequest(this,'templateList');
this.setLoading('templates',true);
try{
const _6=await this.callCloud('listScoreTemplates');
if(!_4.isRequestCurrent(this,_5))return;
if(!_6||_6.status!=='success'|| !Array.isArray(_6.list))throw new Error('invalid_template_list');
this.setData({
templateList:_6.list,
...(!this.data.authorizationEnforced?{ruleTemplateList:_6.list}:{})
});
}catch(error){
if(!_4.isRequestCurrent(this,_5)||(error&&error.silent))return;
appToast.showToast({
title:_0.copy_d6b9c2f034,
icon:'none'
});
}finally{
if(_4.isRequestCurrent(this,_5))this.setLoading('templates',false);
}
},

onTemplateFieldInput(e){
const{field}=e.currentTarget.dataset;
const _7=e.detail.value;
const _8=field==='description'?_7:_7.trim();
this.setData({
templateForm:{
...this.data.templateForm,
[field]:_8
}
});
},

onTemplateQuestionInput(e){
const{index,field}=e.currentTarget.dataset;
const _9=Number(index);
const questions=this.data.templateForm.questions;
if(!questions[_9]){
return;
}

const _7=e.detail.value;
const _8=field==='scoreLabel'?_7:_7.trim();



this.setData({
[`questionInputValues.${_9}.${field}`]:_8
});
},

onTemplateQuestionBlur(e){
if(this.onPageFieldBlur)this.onPageFieldBlur(e);
const{index,field}=e.currentTarget.dataset;
const _9=Number(index);
let _a=this.data.questionInputValues;
if(!_a[_9]||_a[_9][field]===undefined)return;
this._flushQuestionInputs();
},

onTemplateQuestionAllowUnknownChange(e){
const _9=Number(e.currentTarget.dataset.index);
if(!this.data.templateForm.questions[_9])return;
this.setData({
[`templateForm.questions[${_9}].allowUnknown`]:e.detail.value===true
});
},

addTemplateQuestion(){
let questions=[...this.data.templateForm.questions,createEmptyQuestion()];
let _b=questions.length-1;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
expandedQuestionIndex:_b,
questionFocusIndex:_b,
templateQuestionScrollInto:'question-'+_b,
questionValidationErrors:{}
});
},

_flushQuestionInputs(){
let _c=this.data.questionInputValues;
if(!_c|| !Object.keys(_c).length)return;
let _d={};
const questions=this.data.templateForm.questions||[];
for(let qi in _c){
let _e=Object.assign({},questions[Number(qi)]||{},_c[qi]);
for(let f in _c[qi]){
_d['templateForm.questions['+qi+'].'+f]=_c[qi][f];
}
if(_c[qi].scoreInput!==undefined){
const _f=applyTemplateQuestionScoreInput(_e,_c[qi].scoreInput);
for(const field of['scoreInput','scoreOptions','scoreOptionsText','scoreOptionsPreview','scoreSummaryText','scoreMode']){
_d['templateForm.questions['+qi+'].'+field]=_e[field];
}
if(_f.ok){
for(const field of['minValue','startValue','maxValue','stepValue']){
_d['templateForm.questions['+qi+'].'+field]=_e[field];
}
}
}
}
this.setData(_d);
},

removeTemplateQuestion(e){
const index=Number(e.currentTarget.dataset.index);
this._flushQuestionInputs();
const questions=this.data.templateForm.questions.filter((_,_9)=>_9!==index);
let _g=this.data.expandedQuestionIndex;
if(_g===index){
_g= -1;
}else if(_g>index){
_g-=1;
}
this.setData({
templateForm:{
...this.data.templateForm,
questions:questions
},
expandedQuestionIndex:_g,
questionInputValues:{},
questionValidationErrors:{}
});
},

resetTemplateForm(){
this.setData({
templateForm:emptyTemplateForm(),
questionInputValues:{},
questionValidationErrors:{},
expandedQuestionIndex:-1,
questionFocusIndex:-1,
templateQuestionScrollInto:'',
draggingQuestionIndex:-1
});
},

moveQuestionUp(e){
let index=Number(e.currentTarget.dataset.index);
if(Number.isNaN(index)||index<=0)return;
this._flushQuestionInputs();
let questions=moveItem(this.data.templateForm.questions,index,index-1);
let _g=this.data.expandedQuestionIndex;
if(_g===index)_g=index-1;
else if(_g===index-1)_g=index;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
templateQuestionScrollInto:'question-'+(index-1),
expandedQuestionIndex:_g,
questionInputValues:{},
questionValidationErrors:{}
});
},

moveQuestionDown(e){
let index=Number(e.currentTarget.dataset.index);
let questions=this.data.templateForm.questions;
if(Number.isNaN(index)||index>=questions.length-1)return;
this._flushQuestionInputs();
questions=moveItem(questions,index,index+1);
let _g=this.data.expandedQuestionIndex;
if(_g===index)_g=index+1;
else if(_g===index+1)_g=index;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
templateQuestionScrollInto:'question-'+(index+1),
expandedQuestionIndex:_g,
questionInputValues:{},
questionValidationErrors:{}
});
},

startQuestionDrag(e){
const index=Number(e.currentTarget.dataset.index);
const _h=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_h||Number.isNaN(index))return;
let _i=_h.clientY!=null?_h.clientY:_h.pageY;
this._dragStartY=_i;
this._questionDragState={currentIndex:index};
this._dragLastScrollTime=0;
this._dragEffectiveScrollTop=this.data.templateQuestionScrollTop||0;
this.setData({dragActive:true,draggingQuestionIndex:index,dragInsertIndex:index,questionValidationErrors:{}});
let _j=this;
wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(_k){
if(_k&&_k.length){
_j._questionCardRects=_k;
let _l=_k[index];
if(_l){
_j._dragCardOriginalTop=_l.top;
_j._dragCardLeft=_l.left;
_j._dragCardWidth=_l.width;
_j._fingerOffsetInCard=_i-_l.top;
_j.setData({
dragGhostTop:_l.top,
dragGhostLeft:_l.left,
dragGhostWidth:_l.width,
dragGhostVisible:true
});
}
}
}).exec();
wx.createSelectorQuery().in(this).select('.large-scroll').boundingClientRect(function(_m){
if(_m)_j._questionDragScrollRect=_m;
}).exec();
},

onQuestionDragMove(e){
if(!this._questionDragState||this.data.draggingQuestionIndex<0)return;
let _h=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_h)return;

let _i=_h.clientY!=null?_h.clientY:_h.pageY;
this._dragLastY=_i;
let _j=this;
let now=Date.now();



let sr=this._questionDragScrollRect;
if(sr){
let _n=sr.bottom-sr.top;
let _o=Math.min(70,_n*0.22);
let _p=sr.top+_o;
let _q=sr.bottom-_o;
let _r=0;

if(_i<_p){
let _s=_p-_i;
let _t=Math.min(_s/_o,3);
_r= -Math.round(5*_t);
}else if(_i>_q){
let _s=_i-_q;
let _t=Math.min(_s/_o,3);
_r=Math.round(5*_t);
}

if(_r!==0){
_j._dragEffectiveScrollTop=Math.max(0,(_j._dragEffectiveScrollTop||0)+_r);
}
}



if(_j._lastUpdateTime&&now-_j._lastUpdateTime<33)return;
_j._lastUpdateTime=now;

wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(_k){
if(!_k|| !_k.length|| !_j._questionDragState)return;
_j._questionCardRects=_k;

let y=_j._dragLastY;
if(y==null)return;

let _u=_k.length;
for(let i=0;i<_k.length;i++){
if(y<_k[i].top+_k[i].height/2){
_u=i;
break;
}
}

let sr=_j._questionDragScrollRect;
let _v;
if(_j._fingerOffsetInCard!=null){
_v=y-_j._fingerOffsetInCard;
}else if(_j._dragCardOriginalTop!=null&&_j._dragStartY!=null){
_v=_j._dragCardOriginalTop+(y-_j._dragStartY);
}
if(sr){
let _w=_k[_j._questionDragState.currentIndex];
let _x=_w?_w.height:80;
_v=Math.max(sr.top,Math.min(sr.bottom-_x,_v));
}


let _y={};
if(_u!==_j.data.dragInsertIndex)_y.dragInsertIndex=_u;
if(_v!==_j.data.dragGhostTop)_y.dragGhostTop=_v;
if(_j._dragEffectiveScrollTop!=null)_y.templateQuestionScrollTop=_j._dragEffectiveScrollTop;
if(Object.keys(_y).length)_j.setData(_y);
}).exec();
},

endQuestionDrag(){
let _z=this._questionDragState;
if(!_z)return;
let _10=_z.currentIndex;
let _11=this.data.dragInsertIndex;

let _12=_11>_10?_11-1:_11;
if(_12!==_10&&_12>=0&&_12<this.data.templateForm.questions.length){
let questions=moveItem(this.data.templateForm.questions,_10,_12);
let _g=this.data.expandedQuestionIndex;
if(_g===_10){
_g=_12;
}else if(_10<_12){
if(_g>_10&&_g<=_12)_g-=1;
}else{
if(_g>=_12&&_g<_10)_g+=1;
}
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
expandedQuestionIndex:_g
});
}
this._questionDragState=null;
this._questionCardRects=null;
this._questionDragScrollRect=null;
this._dragLastY=null;
this._dragCardOriginalTop=null;
this._dragStartY=null;
this._dragCardLeft=null;
this._dragCardWidth=null;
this._dragLastScrollTime=0;
this._dragEffectiveScrollTop=null;
this._fingerOffsetInCard=null;
this._lastUpdateTime=null;
this.setData({dragActive:false,draggingQuestionIndex:-1,dragInsertIndex:-1,dragGhostVisible:false,questionInputValues:{}});
},

onQuestionDragCancel(){
this.endQuestionDrag();
},

toggleQuestionExpand(e){
const index=Number(e.currentTarget.dataset.index);
if(Number.isNaN(index))return;
let _13=this.data.expandedQuestionIndex===index;
let _d={
expandedQuestionIndex:_13? -1:index,
questionFocusIndex:-1
};

if(_13){
this._flushQuestionInputs();
}
this.setData(_d);
},

onQuestionContentFocus(e){
if(e&&this.onPageFieldFocus)this.onPageFieldFocus(e);
if(this.data.questionFocusIndex>=0){
this.setData({questionFocusIndex:-1});
}
},

startCreateTemplate(){
this.resetTemplateForm();
this.setData({activeTab:'templates'});
revealScoringEditor(this,'#scoring-template-editor');
},

async saveTemplate(){

this._flushQuestionInputs();

let _14=this.data.templateForm||emptyTemplateForm();
let name=String(_14.name||'').trim();
let description=String(_14.description||'');
if(!name){
appToast.showToast({title:_0.copy_9a51765619,icon:'none'});
return;
}

let _15={};
let _16= -1;
let _17=_14.questions||[];
let questions=[];
for(let qi=0;qi<_17.length;qi++){
let _18=_17[qi];
let q=normalizeTemplateQuestionForForm(_18);
q.question=String(_18.question||'').trim();
q.weight=String(_18.weight==null||_18.weight===''?'1':_18.weight).trim();
q.allowUnknown=_18.allowUnknown===true;
q.scoreLabel=String(_18.scoreLabel||'');
q.scoreInput=String(_18.scoreInput==null?q.stepValue:_18.scoreInput);
const _19=applyTemplateQuestionScoreInput(q,q.scoreInput);

if(!q.question){
_15[qi]={field:'question',msg:_0.copy_e6653bb300};
if(_16=== -1)_16=qi;
}
let _1a=parseFloat(q.weight);
if(!_19.ok){
if(!_15[qi]){
_15[qi]={field:'scoreInput',msg:_2.scoreOptions.template.invalid};
if(_16=== -1)_16=qi;
}
}else if(_19.mode==='continuous'){
let min=parseFloat(q.minValue);
let max=parseFloat(q.maxValue);
if(isNaN(max)||max<=0){
if(!_15[qi]){
_15[qi]={field:'maxValue',msg:_0.copy_17bbfdd98a};
if(_16=== -1)_16=qi;
}
}else if(isNaN(min)||min>=max){
if(!_15[qi]){
_15[qi]={field:'minValue',msg:_0.copy_232398a03b};
if(_16=== -1)_16=qi;
}
}
}
if(isNaN(_1a)||_1a<=0){
if(!_15[qi]){
_15[qi]={field:'weight',msg:_2.unknownRatio.template.questionWeightInvalid};
if(_16=== -1)_16=qi;
}
}
if(q.question)questions.push(q);
}

if(!questions.length){
appToast.showToast({title:_0.copy_d976fb44d6,icon:'none'});
return;
}

if(_16>=0){
let err=_15[_16];
appToast.showModal({content:_0.questionError(_16+1,err.msg),showCancel:false});
this.setData({
questionValidationErrors:_15,
expandedQuestionIndex:_16,
templateQuestionScrollInto:'question-'+_16
});
return;
}

this.setLoading('saveTemplate',true);
try{
const _5={
id:_14.id,
name,
description,
questions
};
const _1b=_4.beginRequest(this,'templateSave');
let _1c=_5;
let _6=null;
while(true){
_6=await this.callCloud('saveScoreTemplate',_1c);
if(!_4.isRequestCurrent(this,_1b))return;
if(_6.status!=='rescore_required')break;
const _1d=_6.impact||{};
const _1e=await new Promise((_1f)=>{
appToast.showModal({
title:_2.rescoreRequiredTitle,
content:_2.rescoreRequiredBody(_1d),
confirmText:_2.rescoreRequiredConfirm,
cancelText:_3.actions.cancel,
success:(_1g)=>_1f(!!_1g.confirm),
fail:()=>_1f(false)
});
});
if(!_1e|| !_4.isRequestCurrent(this,_1b))return;
_1c={
..._5,
confirmRescore:true,
rescoreToken:_1d.rescoreToken
};
}

if(_6.status!=='success'){
appToast.showToast({title:_6.message||_0.copy_215e3c57da,icon:'none'});
return;
}

if(typeof this.invalidateScoreResultsCache==='function')this.invalidateScoreResultsCache();
this.resetTemplateForm();
await this.loadTemplateList();
appToast.showToast({title:_0.copy_743b13ea1b,icon:'success'});
}catch(error){
appToast.showToast({title:_0.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveTemplate',false);
}
},

editTemplate(e){
const index=Number(e.currentTarget.dataset.index);
const _1h=this.data.templateList[index];
if(!_1h){
return;
}

if(!Array.isArray(_1h.questions)){
appToast.showModal({title:_0.copy_44db0286b0,content:_0.copy_d6b9c2f034,showCancel:false});
return;
}

const questions=(_1h.questions||[]).length
?(_1h.questions||[]).map((_18)=>normalizeTemplateQuestionForForm(_18))
:[createEmptyQuestion()];
this.setData({
templateForm:{
id:_1h.id,
name:_1h.name,
description:_1h.description||'',
questions
},
expandedQuestionIndex:-1,
questionFocusIndex:-1,
questionInputValues:{},
questionValidationErrors:{},
templateQuestionScrollInto:'',
templateQuestionScrollTop:0,
activeTab:'templates'
});
revealScoringEditor(this,'#scoring-template-editor');
},

async duplicateTemplate(e){
const{id}=e.currentTarget.dataset;
if(!id){
return;
}

this.setLoading('duplicateTemplate',true);
try{
const _6=await this.callCloud('duplicateScoreTemplate',{id});
if(_6.status!=='success'){
appToast.showToast({
title:_6.message||_0.copy_b433d31323,
icon:'none'
});
return;
}

await this.loadTemplateList();
appToast.showToast({
title:_0.copy_e1035ed73b,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_0.copy_b433d31323,
icon:'none'
});
}finally{
this.setLoading('duplicateTemplate',false);
}
},



importTableTemplate(){
const _1i=this;
chooseTableFile(_1i.callCloud.bind(_1i)).then(function(_1j){
if(!_1j)return;

const _1k=_1j.headers;
const _1l=_1j.rows;
if(_1l.length===0&&_1k.length<=1){
appToast.showToast({title:_0.copy_d2791c48ce,icon:'none'});
return;
}

const _1m=(_1j.fileName||'').replace(/\.(xlsx?|xls|csv)$/i,'');
if(_1m){
const _14=_1i.data.templateForm;
const _d={};
if(!(_14.name||'').trim())_d['templateForm.name']=_1m;
if(!(_14.description||'').trim())_d['templateForm.description']=_1m;
if(Object.keys(_d).length)_1i.setData(_d);
}

const _1n=_1l.slice(0,5);

const _1o=_1i._buildTemplateCsvMapping(_1k);

const _1p=_1k.map((_1q,idx)=>{
const _1r=_1o[idx]||'';
const _1s=TEMPLATE_CSV_FIELDS.find(f=>f.key===_1r);
const _1t=_1n.map(r=>(r[idx]||'').substring(0,30)).filter(s=>s);
return{
header:_1q,
fieldTypeLabel:_1s?_1s.label:'—',
sampleValue:_1t.slice(0,3).join(', ')||'—',
optionIndex:_1r?TEMPLATE_CSV_FIELDS.findIndex(f=>f.key===_1r)+1:0,
optionLabel:_1s?_1s.label:_0.copy_26eba7c49d
};
});

const _1u=[_0.copy_26eba7c49d].concat(TEMPLATE_CSV_FIELDS.map(f=>f.label));
_1i.setData({
showTemplateCsvDialog:true,
templateCsvHeaders:_1k,
templateCsvSamples:_1n,
templateCsvMapping:_1o,
templateCsvFullRows:_1l,
templateCsvReplaceMode:true,
templateCsvImportRows:_1p,
templateCsvImportMappingLabels:_1u
});
}).catch(function(err){
if(err&&err.errMsg&&err.errMsg.indexOf('cancel')=== -1){
appToast.showToast({title:_0.copy_03d69a9d28,icon:'none'});
}
});
},

_parseTemplateCsvLine(_1v){
if(!_1v&&_1v!=='')return[];
const s=String(_1v);
const _6=[];
let _1w='';
let _1x=false;
for(let i=0;i<s.length;i++){
const ch=s[i];
if(_1x){
if(ch==='"'){
if(i+1<s.length&&s[i+1]==='"'){
_1w+='"';
i++;
}else{
_1x=false;
}
}else{
_1w+=ch;
}
}else{
if(ch==='"'){
_1x=true;
}else if(ch===','){
_6.push(_1w);
_1w='';
}else{
_1w+=ch;
}
}
}
_6.push(_1w);

if(_6.length===1&&_6[0].trim()==='')return[];
if(_6.every(c=>c.trim()===''))return[];
return _6;
},

_buildTemplateCsvMapping(_1k){
const _1o={};
const _1y=new Set();

for(let ci=0;ci<_1k.length;ci++){
const hdr=_1k[ci].toLowerCase().trim();
for(const field of TEMPLATE_CSV_FIELDS){
if(_1y.has(field.key))continue;
for(const alias of field.aliases){
if(hdr===alias.toLowerCase()){
_1o[ci]=field.key;
_1y.add(field.key);
break;
}
}
if(_1o[ci])break;
}
if(!_1o[ci]){

for(const field of TEMPLATE_CSV_FIELDS){
if(_1y.has(field.key))continue;
for(const alias of field.aliases){
if(hdr.indexOf(alias.toLowerCase())!== -1){
_1o[ci]=field.key;
_1y.add(field.key);
break;
}
}
if(_1o[ci])break;
}
}
}

for(let ci=0;ci<_1k.length;ci++){
if(_1o[ci])continue;
const hdr=_1k[ci].toLowerCase().trim();
if(!hdr)continue;
let _1z=0;
let _20=null;
for(const field of TEMPLATE_CSV_FIELDS){
if(_1y.has(field.key))continue;
for(const alias of field.aliases){
const _21=_jaccardSimilarity(hdr,alias.toLowerCase());
if(_21>_1z&&_21>=0.3){
_1z=_21;
_20=field.key;
}
}
}
if(_20){
_1o[ci]=_20;
_1y.add(_20);
}
}
return _1o;

function _jaccardSimilarity(a,b){
if(!a|| !b)return 0;
const _22=new Set(a.split(''));
const _23=new Set(b.split(''));
const _24=new Set([..._22,..._23]);
let _25=0;
for(const ch of _22){if(_23.has(ch))_25++;}
return _25/_24.size;
}
},

onTemplateCsvMappingChange(e){
const idx=Number(e.currentTarget.dataset.index);
const _26=Number(e.detail.value);
const _27=this.data.templateCsvImportRows.slice();
const _1o=Object.assign({},this.data.templateCsvMapping);
if(_26===0){

delete _1o[idx];
_27[idx].optionIndex=0;
_27[idx].optionLabel=_0.copy_26eba7c49d;
_27[idx].fieldTypeLabel='—';
}else{
const field=TEMPLATE_CSV_FIELDS[_26-1];
_1o[idx]=field.key;
_27[idx].optionIndex=_26;
_27[idx].optionLabel=field.label;
_27[idx].fieldTypeLabel=field.label;
}
this.setData({
templateCsvMapping:_1o,
templateCsvImportRows:_27
});
},

confirmTemplateCsvImport(){
const _1o=this.data.templateCsvMapping;
const _27=this.data.templateCsvFullRows;
const _28=this.data.templateCsvReplaceMode;


const _29={};
for(const ci in _1o){
_29[_1o[ci]]=Number(ci);
}

const _2a=_29['question'];
if(_2a==null){
appToast.showToast({title:_0.copy_da19b42124,icon:'none'});
return;
}

const _2b={
weight:'1',
allowUnknown:false,
scoreLabel:'',
minValue:'0',
startValue:'0',
maxValue:'10',
stepValue:'1'
};

const _2c=[];
for(const row of _27){
const _2d=(row[_2a]||'').trim();
if(!_2d)continue;// Skip empty questions
const q=createEmptyQuestion();
q.question=_2d;
for(const fk of['scoreLabel','minValue','startValue','maxValue','stepValue']){
const col=_29[fk];
if(col!=null){
const _2e=(row[col]||'').trim();
if(_2e){
q[fk]=_2e;
}else{
q[fk]=_2b[fk];
}
}else{
q[fk]=_2b[fk];
}
}
const _2f=_29.weight;
q.weight=_2f==null?_2b.weight:String(row[_2f]||'').trim()||_2b.weight;
const _2g=_29.allowUnknown;
const _2h=_2g==null?'':String(row[_2g]||'').trim().toLowerCase();
q.allowUnknown=['1','true','yes',_2.unknownRatio.template.csvYes].includes(_2h);
q.scoreInput=q.stepValue||'1';
q.scoreOptions=[];
applyTemplateQuestionScoreInput(q,q.scoreInput);
_2c.push(q);
}

if(!_2c.length){
appToast.showToast({title:_0.copy_d1f2f20702,icon:'none'});
return;
}


this._flushQuestionInputs();

let _2i;
if(_28){
_2i=_2c;
}else{
_2i=(this.data.templateForm.questions||[]).concat(_2c);
}

this.setData({
showTemplateCsvDialog:false,
templateCsvHeaders:[],
templateCsvSamples:[],
templateCsvMapping:{},
templateCsvFullRows:[],
templateCsvImportRows:[],
templateForm:Object.assign({},this.data.templateForm,{questions:_2i}),
expandedQuestionIndex:-1,
questionInputValues:{},
questionValidationErrors:{}
});

appToast.showToast({title:_0.copy_4c8603086a+_2c.length+_0.copy_9ff661a507,icon:'success'});
},

cancelTemplateCsvImport(){
this.setData({
showTemplateCsvDialog:false,
templateCsvHeaders:[],
templateCsvSamples:[],
templateCsvMapping:{},
templateCsvFullRows:[],
templateCsvImportRows:[]
});
},

toggleTemplateCsvReplaceMode(){
this.setData({templateCsvReplaceMode:!this.data.templateCsvReplaceMode});
},

exportTemplate(){
this._flushQuestionInputs();
const questions=this.data.templateForm.questions||[];
if(!questions.length){
appToast.showToast({title:_0.copy_f35362f117,icon:'none'});
return;
}
const _1i=this;
appToast.showActionSheet({
itemList:[_0.copy_7ffcbc33aa,_0.copy_5503123f4c],
success:(res)=>{
const _2j=res.tapIndex===0?'csv':'excel';
const _1k=[
{key:'question',label:_0.copy_1af596e2ba},
{key:'scoreLabel',label:_0.copy_fd0da10351},
{key:'weight',label:_2.unknownRatio.template.questionWeight},
{key:'allowUnknown',label:_2.unknownRatio.template.allowUnknown},
{key:'minValue',label:_0.copy_e24b33ba5f},
{key:'startValue',label:_0.copy_4366ed3bb6},
{key:'maxValue',label:_0.copy_8ca6566932},
{key:'stepValue',label:_0.copy_4b62966880}
];
const _27=questions.map(function(q){
return{
question:q.question||'',
scoreLabel:q.scoreLabel||'',
weight:q.weight||'1',
allowUnknown:q.allowUnknown===true?_2.unknownRatio.template.csvYes:_2.unknownRatio.template.csvNo,
minValue:q.minValue||'0',
startValue:q.startValue||'0',
maxValue:q.maxValue||'10',
stepValue:q.scoreMode==='invalid'?q.scoreInput
:(q.scoreOptions&&q.scoreOptions.length?q.scoreOptions.join(','):(q.stepValue||'1'))
};
});
if(_2j==='excel'){
_1i.callCloud('buildTableFile',{headers:_1k,rows:_27,sheetName:_0.copy_fac1711a09}).then(function(_6){
if(_6&&_6.status==='success'&&_6.fileBase64){
saveAndShareFile(_6.fileBase64,_0.copy_44db0286b0,'xlsx');
}else{
appToast.showToast({title:_0.copy_2b61466286,icon:'none'});
}
}).catch(function(){
appToast.showToast({title:_0.copy_2b61466286,icon:'none'});
});
}else{
saveAndShareFile(buildCsv(_1k,_27),_0.copy_44db0286b0,'csv');
}
}
});
},

startTemplateConfigDrag(e){
const index=Number(e.currentTarget.dataset.index);
const _h=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_h||_h.clientY==null|| !this.data.ruleForm.clauseTemplateConfigs[index])return;
const _i=_h.clientY;
this._templateConfigDragStartY=_i;
const _z=this._templateConfigDragState={currentIndex:index};
this._templateConfigEffectiveScrollTop=this.data.templateConfigScrollTop||0;
this.setData({dragActive:true,draggingClauseTemplateIndex:index,dragTemplateInsertIndex:index,dragTemplateGhostVisible:false});
let _j=this;
wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(_k){
if(_j._templateConfigDragState===_z&&_k&&_k.length){
_j._templateConfigCardRects=_k;
let _l=_k[index];
if(_l){
_j._templateConfigCardOriginalTop=_l.top;
_j._templateConfigCardLeft=_l.left;
_j._templateConfigCardWidth=_l.width;
_j._templateConfigFingerOffsetInCard=_i-_l.top;
_j.setData({
dragTemplateGhostTop:_l.top,
dragTemplateGhostLeft:_l.left,
dragTemplateGhostWidth:_l.width,
dragTemplateGhostVisible:true
});
}
}
}).exec();
wx.createSelectorQuery().in(this).select('.template-config-scroll').boundingClientRect(function(_m){
if(_j._templateConfigDragState===_z&&_m)_j._templateConfigDragScrollRect=_m;
}).exec();
},

onTemplateConfigDragMove(e){
const _z=this._templateConfigDragState;
if(!_z||this.data.draggingClauseTemplateIndex<0)return;
let _h=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_h||_h.clientY==null)return;
const _i=_h.clientY;
this._templateConfigDragLastY=_i;
let _j=this;
let now=Date.now();

let sr=this._templateConfigDragScrollRect;
if(sr){
let _n=sr.bottom-sr.top;
let _o=Math.min(70,_n*0.22);
let _p=sr.top+_o;
let _q=sr.bottom-_o;
let _r=0;
if(_i<_p){
let _s=_p-_i;
let _t=Math.min(_s/_o,3);
_r= -Math.round(5*_t);
}else if(_i>_q){
let _s=_i-_q;
let _t=Math.min(_s/_o,3);
_r=Math.round(5*_t);
}
if(_r!==0){
_j._templateConfigEffectiveScrollTop=Math.max(0,(_j._templateConfigEffectiveScrollTop||0)+_r);
}
}

if(_j._templateConfigLastUpdateTime&&now-_j._templateConfigLastUpdateTime<33)return;
_j._templateConfigLastUpdateTime=now;

wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(_k){
if(!_k|| !_k.length||_j._templateConfigDragState!==_z)return;
_j._templateConfigCardRects=_k;
let y=_j._templateConfigDragLastY;
if(y==null)return;

let _u=_k.length;
for(let i=0;i<_k.length;i++){
if(y<_k[i].top+_k[i].height/2){
_u=i;
break;
}
}

let sr=_j._templateConfigDragScrollRect;
let _v;
if(_j._templateConfigFingerOffsetInCard!=null){
_v=y-_j._templateConfigFingerOffsetInCard;
}else if(_j._templateConfigCardOriginalTop!=null&&_j._templateConfigDragStartY!=null){
_v=_j._templateConfigCardOriginalTop+(y-_j._templateConfigDragStartY);
}
if(sr){
let _w=_k[_j._templateConfigDragState.currentIndex];
let _x=_w?_w.height:60;
_v=Math.max(sr.top,Math.min(sr.bottom-_x,_v));
}

let _y={};
if(_u!==_j.data.dragTemplateInsertIndex)_y.dragTemplateInsertIndex=_u;
if(_v!==_j.data.dragTemplateGhostTop)_y.dragTemplateGhostTop=_v;
if(_j._templateConfigEffectiveScrollTop!=null)_y.templateConfigScrollTop=_j._templateConfigEffectiveScrollTop;
if(Object.keys(_y).length)_j.setData(_y);
}).exec();
},

endTemplateConfigDrag(e){
const _z=this._templateConfigDragState;
if(!_z)return;
const _2k=_z.currentIndex;
const _2l=this.data.dragTemplateInsertIndex;
const to=_2l>_2k?_2l-1:_2l;
const _2m=this.data.ruleForm.clauseTemplateConfigs;
const _2n=(!e||e.type!=='touchcancel')&&to!==_2k&&_2m[_2k]&&_2m[to]
?this.buildClauseTemplateListPatch(moveItem(_2m,_2k,to)):{};
this._templateConfigDragState=null;
this._templateConfigCardRects=null;
this._templateConfigDragScrollRect=null;
this._templateConfigDragLastY=null;
this._templateConfigCardOriginalTop=null;
this._templateConfigDragStartY=null;
this._templateConfigCardLeft=null;
this._templateConfigCardWidth=null;
this._templateConfigEffectiveScrollTop=null;
this._templateConfigFingerOffsetInCard=null;
this._templateConfigLastUpdateTime=null;
this.setData({..._2n,dragActive:false,draggingClauseTemplateIndex:-1,dragTemplateInsertIndex:-1,dragTemplateGhostVisible:false});
},

onTemplateConfigDragCancel(){
this.endTemplateConfigDrag({type:'touchcancel'});
},

deleteTemplate(e){
const{id}=e.currentTarget.dataset;
appToast.showModal({
title:_0.copy_697796da96,
content:_0.copy_4e5413a807,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const _6=await this.callCloud('deleteScoreTemplate',{id});
if(_6.status!=='success'){
appToast.showToast({
title:_6.message||_0.copy_076bb5d383,
icon:'none'
});
return;
}

await this.loadTemplateList();
appToast.showToast({
title:_0.copy_cf540b4349,
icon:'success'
});
}catch(error){
appToast.showToast({
title:_0.copy_076bb5d383,
icon:'none'
});
}
}
});
}
}
});
