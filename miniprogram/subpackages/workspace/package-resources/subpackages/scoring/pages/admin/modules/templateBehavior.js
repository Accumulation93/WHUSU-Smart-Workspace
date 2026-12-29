const _0=require('../../../../../../../../utils/appToast');
const _1=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior');


const _2=require('./adminUtils');
const _3=require('../../../../../locales/zh-CN/scoringExtension');
const _4=require('../../../../../../../../locales/zh-CN/common');
const{revealScoringEditor}=require('./editorNavigation');
const{TEMPLATE_CSV_FIELDS,emptyTemplateForm,createEmptyQuestion,normalizeTemplateQuestionForForm,
applyTemplateQuestionScoreInput,moveItem}=_2;
const{chooseTableFile,buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');
const _5=require('../../../../../../../../utils/orgSession');

module.exports=Behavior({
methods:{
async loadTemplateList(){
const _6=_5.beginRequest(this,'templateList');
this.setLoading('templates',true);
try{
const _7=await this.callCloud('listScoreTemplates');
if(!_5.isRequestCurrent(this,_6))return;
if(!_7||_7.status!=='success'|| !Array.isArray(_7.list))throw new Error('invalid_template_list');
this.setData({
templateList:_7.list,
...(!this.data.authorizationEnforced?{ruleTemplateList:_7.list}:{})
});
}catch(error){
if(!_5.isRequestCurrent(this,_6)||(error&&error.silent))return;
_0.showToast({
title:_1.copy_d6b9c2f034,
icon:'none'
});
}finally{
if(_5.isRequestCurrent(this,_6))this.setLoading('templates',false);
}
},

onTemplateFieldInput(e){
const{field}=e.currentTarget.dataset;
const _8=e.detail.value;
const _9=field==='description'?_8:_8.trim();
this.setData({
templateForm:{
...this.data.templateForm,
[field]:_9
}
});
},

onTemplateQuestionInput(e){
const{index,field}=e.currentTarget.dataset;
const _a=Number(index);
const questions=this.data.templateForm.questions;
if(!questions[_a]){
return;
}

const _8=e.detail.value;
const _9=field==='scoreLabel'?_8:_8.trim();



this.setData({
[`questionInputValues.${_a}.${field}`]:_9
});
},

onTemplateQuestionBlur(e){
if(this.onPageFieldBlur)this.onPageFieldBlur(e);
const{index,field}=e.currentTarget.dataset;
const _a=Number(index);
let _b=this.data.questionInputValues;
if(!_b[_a]||_b[_a][field]===undefined)return;
this._flushQuestionInputs();
},

onTemplateQuestionAllowUnknownChange(e){
const _a=Number(e.currentTarget.dataset.index);
if(!this.data.templateForm.questions[_a])return;
this.setData({
[`templateForm.questions[${_a}].allowUnknown`]:e.detail.value===true
});
},

addTemplateQuestion(){
let questions=[...this.data.templateForm.questions,createEmptyQuestion()];
let _c=questions.length-1;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
expandedQuestionIndex:_c,
questionFocusIndex:_c,
templateQuestionScrollInto:'question-'+_c,
questionValidationErrors:{}
});
},

_flushQuestionInputs(){
let _d=this.data.questionInputValues;
if(!_d|| !Object.keys(_d).length)return;
let _e={};
const questions=this.data.templateForm.questions||[];
for(let qi in _d){
let _f=Object.assign({},questions[Number(qi)]||{},_d[qi]);
for(let f in _d[qi]){
_e['templateForm.questions['+qi+'].'+f]=_d[qi][f];
}
if(_d[qi].scoreInput!==undefined){
const _g=applyTemplateQuestionScoreInput(_f,_d[qi].scoreInput);
for(const field of['scoreInput','scoreOptions','scoreOptionsText','scoreOptionsPreview','scoreSummaryText','scoreMode']){
_e['templateForm.questions['+qi+'].'+field]=_f[field];
}
if(_g.ok){
for(const field of['minValue','startValue','maxValue','stepValue']){
_e['templateForm.questions['+qi+'].'+field]=_f[field];
}
}
}
}
this.setData(_e);
},

removeTemplateQuestion(e){
const index=Number(e.currentTarget.dataset.index);
this._flushQuestionInputs();
const questions=this.data.templateForm.questions.filter((_,_a)=>_a!==index);
let _h=this.data.expandedQuestionIndex;
if(_h===index){
_h= -1;
}else if(_h>index){
_h-=1;
}
this.setData({
templateForm:{
...this.data.templateForm,
questions:questions
},
expandedQuestionIndex:_h,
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
let _h=this.data.expandedQuestionIndex;
if(_h===index)_h=index-1;
else if(_h===index-1)_h=index;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
templateQuestionScrollInto:'question-'+(index-1),
expandedQuestionIndex:_h,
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
let _h=this.data.expandedQuestionIndex;
if(_h===index)_h=index+1;
else if(_h===index+1)_h=index;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
templateQuestionScrollInto:'question-'+(index+1),
expandedQuestionIndex:_h,
questionInputValues:{},
questionValidationErrors:{}
});
},

startQuestionDrag(e){
const index=Number(e.currentTarget.dataset.index);
const _i=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_i||Number.isNaN(index))return;
let _j=_i.clientY!=null?_i.clientY:_i.pageY;
this._dragStartY=_j;
this._questionDragState={currentIndex:index};
this._dragLastScrollTime=0;
this._dragEffectiveScrollTop=this.data.templateQuestionScrollTop||0;
this.setData({dragActive:true,draggingQuestionIndex:index,dragInsertIndex:index,questionValidationErrors:{}});
let _k=this;
wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(_l){
if(_l&&_l.length){
_k._questionCardRects=_l;
let _m=_l[index];
if(_m){
_k._dragCardOriginalTop=_m.top;
_k._dragCardLeft=_m.left;
_k._dragCardWidth=_m.width;
_k._fingerOffsetInCard=_j-_m.top;
_k.setData({
dragGhostTop:_m.top,
dragGhostLeft:_m.left,
dragGhostWidth:_m.width,
dragGhostVisible:true
});
}
}
}).exec();
wx.createSelectorQuery().in(this).select('.large-scroll').boundingClientRect(function(_n){
if(_n)_k._questionDragScrollRect=_n;
}).exec();
},

onQuestionDragMove(e){
if(!this._questionDragState||this.data.draggingQuestionIndex<0)return;
let _i=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_i)return;

let _j=_i.clientY!=null?_i.clientY:_i.pageY;
this._dragLastY=_j;
let _k=this;
let now=Date.now();



let sr=this._questionDragScrollRect;
if(sr){
let _o=sr.bottom-sr.top;
let _p=Math.min(70,_o*0.22);
let _q=sr.top+_p;
let _r=sr.bottom-_p;
let _s=0;

if(_j<_q){
let _t=_q-_j;
let _u=Math.min(_t/_p,3);
_s= -Math.round(5*_u);
}else if(_j>_r){
let _t=_j-_r;
let _u=Math.min(_t/_p,3);
_s=Math.round(5*_u);
}

if(_s!==0){
_k._dragEffectiveScrollTop=Math.max(0,(_k._dragEffectiveScrollTop||0)+_s);
}
}



if(_k._lastUpdateTime&&now-_k._lastUpdateTime<33)return;
_k._lastUpdateTime=now;

wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(_l){
if(!_l|| !_l.length|| !_k._questionDragState)return;
_k._questionCardRects=_l;

let y=_k._dragLastY;
if(y==null)return;

let _v=_l.length;
for(let i=0;i<_l.length;i++){
if(y<_l[i].top+_l[i].height/2){
_v=i;
break;
}
}

let sr=_k._questionDragScrollRect;
let _w;
if(_k._fingerOffsetInCard!=null){
_w=y-_k._fingerOffsetInCard;
}else if(_k._dragCardOriginalTop!=null&&_k._dragStartY!=null){
_w=_k._dragCardOriginalTop+(y-_k._dragStartY);
}
if(sr){
let _x=_l[_k._questionDragState.currentIndex];
let _y=_x?_x.height:80;
_w=Math.max(sr.top,Math.min(sr.bottom-_y,_w));
}


let _z={};
if(_v!==_k.data.dragInsertIndex)_z.dragInsertIndex=_v;
if(_w!==_k.data.dragGhostTop)_z.dragGhostTop=_w;
if(_k._dragEffectiveScrollTop!=null)_z.templateQuestionScrollTop=_k._dragEffectiveScrollTop;
if(Object.keys(_z).length)_k.setData(_z);
}).exec();
},

endQuestionDrag(){
let _10=this._questionDragState;
if(!_10)return;
let _11=_10.currentIndex;
let _12=this.data.dragInsertIndex;

let _13=_12>_11?_12-1:_12;
if(_13!==_11&&_13>=0&&_13<this.data.templateForm.questions.length){
let questions=moveItem(this.data.templateForm.questions,_11,_13);
let _h=this.data.expandedQuestionIndex;
if(_h===_11){
_h=_13;
}else if(_11<_13){
if(_h>_11&&_h<=_13)_h-=1;
}else{
if(_h>=_13&&_h<_11)_h+=1;
}
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
expandedQuestionIndex:_h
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
let _14=this.data.expandedQuestionIndex===index;
let _e={
expandedQuestionIndex:_14? -1:index,
questionFocusIndex:-1
};

if(_14){
this._flushQuestionInputs();
}
this.setData(_e);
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

let _15=this.data.templateForm||emptyTemplateForm();
let name=String(_15.name||'').trim();
let description=String(_15.description||'');
if(!name){
_0.showToast({title:_1.copy_9a51765619,icon:'none'});
return;
}

let _16={};
let _17= -1;
let _18=_15.questions||[];
let questions=[];
for(let qi=0;qi<_18.length;qi++){
let _19=_18[qi];
let q=normalizeTemplateQuestionForForm(_19);
q.question=String(_19.question||'').trim();
q.weight=String(_19.weight==null||_19.weight===''?'1':_19.weight).trim();
q.allowUnknown=_19.allowUnknown===true;
q.scoreLabel=String(_19.scoreLabel||'');
q.scoreInput=String(_19.scoreInput==null?q.stepValue:_19.scoreInput);
const _1a=applyTemplateQuestionScoreInput(q,q.scoreInput);

if(!q.question){
_16[qi]={field:'question',msg:_1.copy_e6653bb300};
if(_17=== -1)_17=qi;
}
let _1b=parseFloat(q.weight);
if(!_1a.ok){
if(!_16[qi]){
_16[qi]={field:'scoreInput',msg:_3.scoreOptions.template.invalid};
if(_17=== -1)_17=qi;
}
}else if(_1a.mode==='continuous'){
let min=parseFloat(q.minValue);
let max=parseFloat(q.maxValue);
if(isNaN(max)||max<=0){
if(!_16[qi]){
_16[qi]={field:'maxValue',msg:_1.copy_17bbfdd98a};
if(_17=== -1)_17=qi;
}
}else if(isNaN(min)||min>=max){
if(!_16[qi]){
_16[qi]={field:'minValue',msg:_1.copy_232398a03b};
if(_17=== -1)_17=qi;
}
}
}
if(isNaN(_1b)||_1b<=0){
if(!_16[qi]){
_16[qi]={field:'weight',msg:_3.unknownRatio.template.questionWeightInvalid};
if(_17=== -1)_17=qi;
}
}
if(q.question)questions.push(q);
}

if(!questions.length){
_0.showToast({title:_1.copy_d976fb44d6,icon:'none'});
return;
}

if(_17>=0){
let err=_16[_17];
_0.showModal({content:_1.questionError(_17+1,err.msg),showCancel:false});
this.setData({
questionValidationErrors:_16,
expandedQuestionIndex:_17,
templateQuestionScrollInto:'question-'+_17
});
return;
}

this.setLoading('saveTemplate',true);
try{
const _6={
id:_15.id,
name,
description,
questions
};
const _1c=_5.beginRequest(this,'templateSave');
let _1d=_6;
let _7=null;
while(true){
_7=await this.callCloud('saveScoreTemplate',_1d);
if(!_5.isRequestCurrent(this,_1c))return;
if(_7.status!=='rescore_required')break;
const _1e=_7.impact||{};
const _1f=await new Promise((_1g)=>{
_0.showModal({
title:_3.rescoreRequiredTitle,
content:_3.rescoreRequiredBody(_1e),
confirmText:_3.rescoreRequiredConfirm,
cancelText:_4.actions.cancel,
success:(_1h)=>_1g(!!_1h.confirm),
fail:()=>_1g(false)
});
});
if(!_1f|| !_5.isRequestCurrent(this,_1c))return;
_1d={
..._6,
confirmRescore:true,
rescoreToken:_1e.rescoreToken
};
}

if(_7.status!=='success'){
_0.showToast({title:_7.message||_1.copy_215e3c57da,icon:'none'});
return;
}

if(typeof this.invalidateScoreResultsCache==='function')this.invalidateScoreResultsCache();
this.resetTemplateForm();
await this.loadTemplateList();
_0.showToast({title:_1.copy_743b13ea1b,icon:'success'});
}catch(error){
_0.showToast({title:_1.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveTemplate',false);
}
},

editTemplate(e){
const index=Number(e.currentTarget.dataset.index);
const _1i=this.data.templateList[index];
if(!_1i){
return;
}

if(!Array.isArray(_1i.questions)){
_0.showModal({title:_1.copy_44db0286b0,content:_1.copy_d6b9c2f034,showCancel:false});
return;
}

const questions=(_1i.questions||[]).length
?(_1i.questions||[]).map((_19)=>normalizeTemplateQuestionForForm(_19))
:[createEmptyQuestion()];
this.setData({
templateForm:{
id:_1i.id,
name:_1i.name,
description:_1i.description||'',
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
const _7=await this.callCloud('duplicateScoreTemplate',{id});
if(_7.status!=='success'){
_0.showToast({
title:_7.message||_1.copy_b433d31323,
icon:'none'
});
return;
}

await this.loadTemplateList();
_0.showToast({
title:_1.copy_e1035ed73b,
icon:'success'
});
}catch(error){
_0.showToast({
title:_1.copy_b433d31323,
icon:'none'
});
}finally{
this.setLoading('duplicateTemplate',false);
}
},



importTableTemplate(){
const _1j=this;
chooseTableFile(_1j.callCloud.bind(_1j)).then(function(_1k){
if(!_1k)return;

const _1l=_1k.headers;
const _1m=_1k.rows;
if(_1m.length===0&&_1l.length<=1){
_0.showToast({title:_1.copy_d2791c48ce,icon:'none'});
return;
}

const _1n=(_1k.fileName||'').replace(/\.(xlsx?|xls|csv)$/i,'');
if(_1n){
const _15=_1j.data.templateForm;
const _e={};
if(!(_15.name||'').trim())_e['templateForm.name']=_1n;
if(!(_15.description||'').trim())_e['templateForm.description']=_1n;
if(Object.keys(_e).length)_1j.setData(_e);
}

const _1o=_1m.slice(0,5);

const _1p=_1j._buildTemplateCsvMapping(_1l);

const _1q=_1l.map((_1r,idx)=>{
const _1s=_1p[idx]||'';
const _1t=TEMPLATE_CSV_FIELDS.find(f=>f.key===_1s);
const _1u=_1o.map(r=>(r[idx]||'').substring(0,30)).filter(s=>s);
return{
header:_1r,
fieldTypeLabel:_1t?_1t.label:'—',
sampleValue:_1u.slice(0,3).join(', ')||'—',
optionIndex:_1s?TEMPLATE_CSV_FIELDS.findIndex(f=>f.key===_1s)+1:0,
optionLabel:_1t?_1t.label:_1.copy_26eba7c49d
};
});

const _1v=[_1.copy_26eba7c49d].concat(TEMPLATE_CSV_FIELDS.map(f=>f.label));
_1j.setData({
showTemplateCsvDialog:true,
templateCsvHeaders:_1l,
templateCsvSamples:_1o,
templateCsvMapping:_1p,
templateCsvFullRows:_1m,
templateCsvReplaceMode:true,
templateCsvImportRows:_1q,
templateCsvImportMappingLabels:_1v
});
}).catch(function(err){
if(err&&err.errMsg&&err.errMsg.indexOf('cancel')=== -1){
_0.showToast({title:_1.copy_03d69a9d28,icon:'none'});
}
});
},

_parseTemplateCsvLine(_1w){
if(!_1w&&_1w!=='')return[];
const s=String(_1w);
const _7=[];
let _1x='';
let _1y=false;
for(let i=0;i<s.length;i++){
const ch=s[i];
if(_1y){
if(ch==='"'){
if(i+1<s.length&&s[i+1]==='"'){
_1x+='"';
i++;
}else{
_1y=false;
}
}else{
_1x+=ch;
}
}else{
if(ch==='"'){
_1y=true;
}else if(ch===','){
_7.push(_1x);
_1x='';
}else{
_1x+=ch;
}
}
}
_7.push(_1x);

if(_7.length===1&&_7[0].trim()==='')return[];
if(_7.every(c=>c.trim()===''))return[];
return _7;
},

_buildTemplateCsvMapping(_1l){
const _1p={};
const _1z=new Set();

for(let ci=0;ci<_1l.length;ci++){
const hdr=_1l[ci].toLowerCase().trim();
for(const field of TEMPLATE_CSV_FIELDS){
if(_1z.has(field.key))continue;
for(const alias of field.aliases){
if(hdr===alias.toLowerCase()){
_1p[ci]=field.key;
_1z.add(field.key);
break;
}
}
if(_1p[ci])break;
}
if(!_1p[ci]){

for(const field of TEMPLATE_CSV_FIELDS){
if(_1z.has(field.key))continue;
for(const alias of field.aliases){
if(hdr.indexOf(alias.toLowerCase())!== -1){
_1p[ci]=field.key;
_1z.add(field.key);
break;
}
}
if(_1p[ci])break;
}
}
}

for(let ci=0;ci<_1l.length;ci++){
if(_1p[ci])continue;
const hdr=_1l[ci].toLowerCase().trim();
if(!hdr)continue;
let _20=0;
let _21=null;
for(const field of TEMPLATE_CSV_FIELDS){
if(_1z.has(field.key))continue;
for(const alias of field.aliases){
const _22=_jaccardSimilarity(hdr,alias.toLowerCase());
if(_22>_20&&_22>=0.3){
_20=_22;
_21=field.key;
}
}
}
if(_21){
_1p[ci]=_21;
_1z.add(_21);
}
}
return _1p;

function _jaccardSimilarity(a,b){
if(!a|| !b)return 0;
const _23=new Set(a.split(''));
const _24=new Set(b.split(''));
const _25=new Set([..._23,..._24]);
let _26=0;
for(const ch of _23){if(_24.has(ch))_26++;}
return _26/_25.size;
}
},

onTemplateCsvMappingChange(e){
const idx=Number(e.currentTarget.dataset.index);
const _27=Number(e.detail.value);
const _28=this.data.templateCsvImportRows.slice();
const _1p=Object.assign({},this.data.templateCsvMapping);
if(_27===0){

delete _1p[idx];
_28[idx].optionIndex=0;
_28[idx].optionLabel=_1.copy_26eba7c49d;
_28[idx].fieldTypeLabel='—';
}else{
const field=TEMPLATE_CSV_FIELDS[_27-1];
_1p[idx]=field.key;
_28[idx].optionIndex=_27;
_28[idx].optionLabel=field.label;
_28[idx].fieldTypeLabel=field.label;
}
this.setData({
templateCsvMapping:_1p,
templateCsvImportRows:_28
});
},

confirmTemplateCsvImport(){
const _1p=this.data.templateCsvMapping;
const _28=this.data.templateCsvFullRows;
const _29=this.data.templateCsvReplaceMode;


const _2a={};
for(const ci in _1p){
_2a[_1p[ci]]=Number(ci);
}

const _2b=_2a['question'];
if(_2b==null){
_0.showToast({title:_1.copy_da19b42124,icon:'none'});
return;
}

const _2c={
weight:'1',
allowUnknown:false,
scoreLabel:'',
minValue:'0',
startValue:'0',
maxValue:'10',
stepValue:'1'
};

const _2d=[];
for(const row of _28){
const _2e=(row[_2b]||'').trim();
if(!_2e)continue;// Skip empty questions
const q=createEmptyQuestion();
q.question=_2e;
for(const fk of['scoreLabel','minValue','startValue','maxValue','stepValue']){
const col=_2a[fk];
if(col!=null){
const _2f=(row[col]||'').trim();
if(_2f){
q[fk]=_2f;
}else{
q[fk]=_2c[fk];
}
}else{
q[fk]=_2c[fk];
}
}
const _2g=_2a.weight;
q.weight=_2g==null?_2c.weight:String(row[_2g]||'').trim()||_2c.weight;
const _2h=_2a.allowUnknown;
const _2i=_2h==null?'':String(row[_2h]||'').trim().toLowerCase();
q.allowUnknown=['1','true','yes',_3.unknownRatio.template.csvYes].includes(_2i);
q.scoreInput=q.stepValue||'1';
q.scoreOptions=[];
applyTemplateQuestionScoreInput(q,q.scoreInput);
_2d.push(q);
}

if(!_2d.length){
_0.showToast({title:_1.copy_d1f2f20702,icon:'none'});
return;
}


this._flushQuestionInputs();

let _2j;
if(_29){
_2j=_2d;
}else{
_2j=(this.data.templateForm.questions||[]).concat(_2d);
}

this.setData({
showTemplateCsvDialog:false,
templateCsvHeaders:[],
templateCsvSamples:[],
templateCsvMapping:{},
templateCsvFullRows:[],
templateCsvImportRows:[],
templateForm:Object.assign({},this.data.templateForm,{questions:_2j}),
expandedQuestionIndex:-1,
questionInputValues:{},
questionValidationErrors:{}
});

_0.showToast({title:_1.copy_4c8603086a+_2d.length+_1.copy_9ff661a507,icon:'success'});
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
_0.showToast({title:_1.copy_f35362f117,icon:'none'});
return;
}
const _1j=this;
_0.showActionSheet({
itemList:[_1.copy_7ffcbc33aa,_1.copy_5503123f4c],
success:(res)=>{
const _2k=res.tapIndex===0?'csv':'excel';
const _1l=[
{key:'question',label:_1.copy_1af596e2ba},
{key:'scoreLabel',label:_1.copy_fd0da10351},
{key:'weight',label:_3.unknownRatio.template.questionWeight},
{key:'allowUnknown',label:_3.unknownRatio.template.allowUnknown},
{key:'minValue',label:_1.copy_e24b33ba5f},
{key:'startValue',label:_1.copy_4366ed3bb6},
{key:'maxValue',label:_1.copy_8ca6566932},
{key:'stepValue',label:_1.copy_4b62966880}
];
const _28=questions.map(function(q){
return{
question:q.question||'',
scoreLabel:q.scoreLabel||'',
weight:q.weight||'1',
allowUnknown:q.allowUnknown===true?_3.unknownRatio.template.csvYes:_3.unknownRatio.template.csvNo,
minValue:q.minValue||'0',
startValue:q.startValue||'0',
maxValue:q.maxValue||'10',
stepValue:q.scoreMode==='invalid'?q.scoreInput
:(q.scoreOptions&&q.scoreOptions.length?q.scoreOptions.join(','):(q.stepValue||'1'))
};
});
if(_2k==='excel'){
_1j.callCloud('buildTableFile',{headers:_1l,rows:_28,sheetName:_1.copy_fac1711a09}).then(function(_7){
if(_7&&_7.status==='success'&&_7.fileBase64){
saveAndShareFile(_7.fileBase64,_1.copy_44db0286b0,'xlsx');
}else{
_0.showToast({title:_1.copy_2b61466286,icon:'none'});
}
}).catch(function(){
_0.showToast({title:_1.copy_2b61466286,icon:'none'});
});
}else{
saveAndShareFile(buildCsv(_1l,_28),_1.copy_44db0286b0,'csv');
}
}
});
},

startTemplateConfigDrag(e){
const index=Number(e.currentTarget.dataset.index);
const _i=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_i||_i.clientY==null|| !this.data.ruleForm.clauseTemplateConfigs[index])return;
const _j=_i.clientY;
this._templateConfigDragStartY=_j;
const _10=this._templateConfigDragState={currentIndex:index};
this._templateConfigEffectiveScrollTop=this.data.templateConfigScrollTop||0;
this.setData({dragActive:true,draggingClauseTemplateIndex:index,dragTemplateInsertIndex:index,dragTemplateGhostVisible:false});
let _k=this;
wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(_l){
if(_k._templateConfigDragState===_10&&_l&&_l.length){
_k._templateConfigCardRects=_l;
let _m=_l[index];
if(_m){
_k._templateConfigCardOriginalTop=_m.top;
_k._templateConfigCardLeft=_m.left;
_k._templateConfigCardWidth=_m.width;
_k._templateConfigFingerOffsetInCard=_j-_m.top;
_k.setData({
dragTemplateGhostTop:_m.top,
dragTemplateGhostLeft:_m.left,
dragTemplateGhostWidth:_m.width,
dragTemplateGhostVisible:true
});
}
}
}).exec();
wx.createSelectorQuery().in(this).select('.template-config-scroll').boundingClientRect(function(_n){
if(_k._templateConfigDragState===_10&&_n)_k._templateConfigDragScrollRect=_n;
}).exec();
},

onTemplateConfigDragMove(e){
const _10=this._templateConfigDragState;
if(!_10||this.data.draggingClauseTemplateIndex<0)return;
let _i=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!_i||_i.clientY==null)return;
const _j=_i.clientY;
this._templateConfigDragLastY=_j;
let _k=this;
let now=Date.now();

let sr=this._templateConfigDragScrollRect;
if(sr){
let _o=sr.bottom-sr.top;
let _p=Math.min(70,_o*0.22);
let _q=sr.top+_p;
let _r=sr.bottom-_p;
let _s=0;
if(_j<_q){
let _t=_q-_j;
let _u=Math.min(_t/_p,3);
_s= -Math.round(5*_u);
}else if(_j>_r){
let _t=_j-_r;
let _u=Math.min(_t/_p,3);
_s=Math.round(5*_u);
}
if(_s!==0){
_k._templateConfigEffectiveScrollTop=Math.max(0,(_k._templateConfigEffectiveScrollTop||0)+_s);
}
}

if(_k._templateConfigLastUpdateTime&&now-_k._templateConfigLastUpdateTime<33)return;
_k._templateConfigLastUpdateTime=now;

wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(_l){
if(!_l|| !_l.length||_k._templateConfigDragState!==_10)return;
_k._templateConfigCardRects=_l;
let y=_k._templateConfigDragLastY;
if(y==null)return;

let _v=_l.length;
for(let i=0;i<_l.length;i++){
if(y<_l[i].top+_l[i].height/2){
_v=i;
break;
}
}

let sr=_k._templateConfigDragScrollRect;
let _w;
if(_k._templateConfigFingerOffsetInCard!=null){
_w=y-_k._templateConfigFingerOffsetInCard;
}else if(_k._templateConfigCardOriginalTop!=null&&_k._templateConfigDragStartY!=null){
_w=_k._templateConfigCardOriginalTop+(y-_k._templateConfigDragStartY);
}
if(sr){
let _x=_l[_k._templateConfigDragState.currentIndex];
let _y=_x?_x.height:60;
_w=Math.max(sr.top,Math.min(sr.bottom-_y,_w));
}

let _z={};
if(_v!==_k.data.dragTemplateInsertIndex)_z.dragTemplateInsertIndex=_v;
if(_w!==_k.data.dragTemplateGhostTop)_z.dragTemplateGhostTop=_w;
if(_k._templateConfigEffectiveScrollTop!=null)_z.templateConfigScrollTop=_k._templateConfigEffectiveScrollTop;
if(Object.keys(_z).length)_k.setData(_z);
}).exec();
},

endTemplateConfigDrag(e){
const _10=this._templateConfigDragState;
if(!_10)return;
const _2l=_10.currentIndex;
const _2m=this.data.dragTemplateInsertIndex;
const to=_2m>_2l?_2m-1:_2m;
const _2n=this.data.ruleForm.clauseTemplateConfigs;
const _2o=(!e||e.type!=='touchcancel')&&to!==_2l&&_2n[_2l]&&_2n[to]
?this.buildClauseTemplateListPatch(moveItem(_2n,_2l,to)):{};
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
this.setData({..._2o,dragActive:false,draggingClauseTemplateIndex:-1,dragTemplateInsertIndex:-1,dragTemplateGhostVisible:false});
},

onTemplateConfigDragCancel(){
this.endTemplateConfigDrag({type:'touchcancel'});
},

deleteTemplate(e){
const{id}=e.currentTarget.dataset;
_0.showModal({
title:_1.copy_697796da96,
content:_1.copy_4e5413a807,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const _7=await this.callCloud('deleteScoreTemplate',{id});
if(_7.status!=='success'){
_0.showToast({
title:_7.message||_1.copy_076bb5d383,
icon:'none'
});
return;
}

await this.loadTemplateList();
_0.showToast({
title:_1.copy_cf540b4349,
icon:'success'
});
}catch(error){
_0.showToast({
title:_1.copy_076bb5d383,
icon:'none'
});
}
}
});
}
}
});
