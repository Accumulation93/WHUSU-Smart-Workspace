const appToast=require('../../../../../../../../utils/appToast');
const g=require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior');


const _14=require('./adminUtils');
const C=require('../../../../../locales/zh-CN/scoringExtension');
const _15=require('../../../../../../../../locales/zh-CN/common');
const{revealScoringEditor}=require('./editorNavigation');
const{TEMPLATE_CSV_FIELDS,emptyTemplateForm,createEmptyQuestion,normalizeTemplateQuestionForForm,
applyTemplateQuestionScoreInput,moveItem}=_14;
const{chooseTableFile,buildCsv,saveAndShareFile}=require('../../../../../utils/tableFile');
const J=require('../../../../../../../../utils/orgSession');

module.exports=Behavior({
behaviors:[require('../../../../../../../../utils/operationEvents').use('!_buildTemplateCsvMapping _flushQuestionInputs _parseTemplateCsvLine endQuestionDrag endTemplateConfigDrag loadTemplateList onQuestionContentFocus onQuestionDragCancel onQuestionDragMove onTemplateConfigDragCancel onTemplateConfigDragMove onTemplateFieldInput onTemplateQuestionBlur onTemplateQuestionInput resetTemplateForm')],
methods:{
async loadTemplateList(){
const Q=J.beginRequest(this,'templateList');
this.setLoading('templates',true);
try{
const h=await this.callCloud('listScoreTemplates');
if(!J.isRequestCurrent(this,Q))return;
if(!h||h.status!=='success'|| !Array.isArray(h.list))throw new Error('invalid_template_list');
this.setData({
templateList:h.list,
...(!this.data.authorizationEnforced?{ruleTemplateList:h.list}:{})
});
return true;
}catch(error){
if(!J.isRequestCurrent(this,Q)||(error&&error.silent))return;
appToast.showToast({
title:g.copy_d6b9c2f034,
icon:'none'
});
}finally{
if(J.isRequestCurrent(this,Q))this.setLoading('templates',false);
}
},

onTemplateFieldInput(e){
const{field}=e.currentTarget.dataset;
const T=e.detail.value;
const _5=field==='description'?T:T.trim();
this.setData({
templateForm:{
...this.data.templateForm,
[field]:_5
}
});
},

onTemplateQuestionInput(e){
const{index,field}=e.currentTarget.dataset;
const D=Number(index);
const questions=this.data.templateForm.questions;
if(!questions[D]){
return;
}

const T=e.detail.value;
const _5=field==='scoreLabel'?T:T.trim();



this.setData({
[`questionInputValues.${D}.${field}`]:_5
});
},

onTemplateQuestionBlur(e){
if(this.onPageFieldBlur)this.onPageFieldBlur(e);
const{index,field}=e.currentTarget.dataset;
const D=Number(index);
let _l=this.data.questionInputValues;
if(!_l[D]||_l[D][field]===undefined)return;
this._flushQuestionInputs();
},

onTemplateQuestionAllowUnknownChange(e){
const D=Number(e.currentTarget.dataset.index);
if(!this.data.templateForm.questions[D])return;
this.setData({
[`templateForm.questions[${D}].allowUnknown`]:e.detail.value===true
});
},

addTemplateQuestion(){
let questions=[...this.data.templateForm.questions,createEmptyQuestion()];
let _6=questions.length-1;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
expandedQuestionIndex:_6,
questionFocusIndex:_6,
templateQuestionScrollInto:'question-'+_6,
questionValidationErrors:{}
});
},

_flushQuestionInputs(){
let G=this.data.questionInputValues;
if(!G|| !Object.keys(G).length)return;
let w={};
const questions=this.data.templateForm.questions||[];
for(let qi in G){
let _7=Object.assign({},questions[Number(qi)]||{},G[qi]);
for(let f in G[qi]){
w['templateForm.questions['+qi+'].'+f]=G[qi][f];
}
if(G[qi].scoreInput!==undefined){
const _16=applyTemplateQuestionScoreInput(_7,G[qi].scoreInput);
for(const field of['scoreInput','scoreOptions','scoreOptionsText','scoreOptionsPreview','scoreSummaryText','scoreMode']){
w['templateForm.questions['+qi+'].'+field]=_7[field];
}
if(_16.ok){
for(const field of['minValue','startValue','maxValue','stepValue']){
w['templateForm.questions['+qi+'].'+field]=_7[field];
}
}
}
}
this.setData(w);
},

removeTemplateQuestion(e){
const index=Number(e.currentTarget.dataset.index);
this._flushQuestionInputs();
const questions=this.data.templateForm.questions.filter((_,D)=>D!==index);
let j=this.data.expandedQuestionIndex;
if(j===index){
j= -1;
}else if(j>index){
j-=1;
}
this.setData({
templateForm:{
...this.data.templateForm,
questions:questions
},
expandedQuestionIndex:j,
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
let j=this.data.expandedQuestionIndex;
if(j===index)j=index-1;
else if(j===index-1)j=index;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
templateQuestionScrollInto:'question-'+(index-1),
expandedQuestionIndex:j,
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
let j=this.data.expandedQuestionIndex;
if(j===index)j=index+1;
else if(j===index+1)j=index;
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
templateQuestionScrollInto:'question-'+(index+1),
expandedQuestionIndex:j,
questionInputValues:{},
questionValidationErrors:{}
});
},

startQuestionDrag(e){
const index=Number(e.currentTarget.dataset.index);
const m=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!m||Number.isNaN(index))return;
let n=m.clientY!=null?m.clientY:m.pageY;
this._dragStartY=n;
this._questionDragState={currentIndex:index};
this._dragLastScrollTime=0;
this._dragEffectiveScrollTop=this.data.templateQuestionScrollTop||0;
this.setData({dragActive:true,draggingQuestionIndex:index,dragInsertIndex:index,questionValidationErrors:{}});
let d=this;
wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(k){
if(k&&k.length){
d._questionCardRects=k;
let o=k[index];
if(o){
d._dragCardOriginalTop=o.top;
d._dragCardLeft=o.left;
d._dragCardWidth=o.width;
d._fingerOffsetInCard=n-o.top;
d.setData({
dragGhostTop:o.top,
dragGhostLeft:o.left,
dragGhostWidth:o.width,
dragGhostVisible:true
});
}
}
}).exec();
wx.createSelectorQuery().in(this).select('.large-scroll').boundingClientRect(function(U){
if(U)d._questionDragScrollRect=U;
}).exec();
},

onQuestionDragMove(e){
if(!this._questionDragState||this.data.draggingQuestionIndex<0)return;
let m=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!m)return;

let n=m.clientY!=null?m.clientY:m.pageY;
this._dragLastY=n;
let d=this;
let now=Date.now();



let sr=this._questionDragScrollRect;
if(sr){
let _8=sr.bottom-sr.top;
let E=Math.min(70,_8*0.22);
let V=sr.top+E;
let W=sr.bottom-E;
let F=0;

if(n<V){
let K=V-n;
let L=Math.min(K/E,3);
F= -Math.round(5*L);
}else if(n>W){
let K=n-W;
let L=Math.min(K/E,3);
F=Math.round(5*L);
}

if(F!==0){
d._dragEffectiveScrollTop=Math.max(0,(d._dragEffectiveScrollTop||0)+F);
}
}



if(d._lastUpdateTime&&now-d._lastUpdateTime<33)return;
d._lastUpdateTime=now;

wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(k){
if(!k|| !k.length|| !d._questionDragState)return;
d._questionCardRects=k;

let y=d._dragLastY;
if(y==null)return;

let M=k.length;
for(let i=0;i<k.length;i++){
if(y<k[i].top+k[i].height/2){
M=i;
break;
}
}

let sr=d._questionDragScrollRect;
let t;
if(d._fingerOffsetInCard!=null){
t=y-d._fingerOffsetInCard;
}else if(d._dragCardOriginalTop!=null&&d._dragStartY!=null){
t=d._dragCardOriginalTop+(y-d._dragStartY);
}
if(sr){
let X=k[d._questionDragState.currentIndex];
let _9=X?X.height:80;
t=Math.max(sr.top,Math.min(sr.bottom-_9,t));
}


let x={};
if(M!==d.data.dragInsertIndex)x.dragInsertIndex=M;
if(t!==d.data.dragGhostTop)x.dragGhostTop=t;
if(d._dragEffectiveScrollTop!=null)x.templateQuestionScrollTop=d._dragEffectiveScrollTop;
if(Object.keys(x).length)d.setData(x);
}).exec();
},

endQuestionDrag(){
let z=this._questionDragState;
if(!z)return;
let N=z.currentIndex;
let _a=this.data.dragInsertIndex;

let H=_a>N?_a-1:_a;
if(H!==N&&H>=0&&H<this.data.templateForm.questions.length){
let questions=moveItem(this.data.templateForm.questions,N,H);
let j=this.data.expandedQuestionIndex;
if(j===N){
j=H;
}else if(N<H){
if(j>N&&j<=H)j-=1;
}else{
if(j>=H&&j<N)j+=1;
}
this.setData({
templateForm:{...this.data.templateForm,questions:questions},
expandedQuestionIndex:j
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
let _m=this.data.expandedQuestionIndex===index;
let w={
expandedQuestionIndex:_m? -1:index,
questionFocusIndex:-1
};

if(_m){
this._flushQuestionInputs();
}
this.setData(w);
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

let O=this.data.templateForm||emptyTemplateForm();
let name=String(O.name||'').trim();
let description=String(O.description||'');
if(!name){
appToast.showToast({title:g.copy_9a51765619,icon:'none'});
return;
}

let A={};
let p= -1;
let _n=O.questions||[];
let questions=[];
for(let qi=0;qi<_n.length;qi++){
let B=_n[qi];
let q=normalizeTemplateQuestionForForm(B);
q.question=String(B.question||'').trim();
q.weight=String(B.weight==null||B.weight===''?'1':B.weight).trim();
q.allowUnknown=B.allowUnknown===true;
q.scoreLabel=String(B.scoreLabel||'');
q.scoreInput=String(B.scoreInput==null?q.stepValue:B.scoreInput);
const _o=applyTemplateQuestionScoreInput(q,q.scoreInput);

if(!q.question){
A[qi]={field:'question',msg:g.copy_e6653bb300};
if(p=== -1)p=qi;
}
let _p=parseFloat(q.weight);
if(!_o.ok){
if(!A[qi]){
A[qi]={field:'scoreInput',msg:C.scoreOptions.template.invalid};
if(p=== -1)p=qi;
}
}else if(_o.mode==='continuous'){
let min=parseFloat(q.minValue);
let max=parseFloat(q.maxValue);
if(isNaN(max)||max<=0){
if(!A[qi]){
A[qi]={field:'maxValue',msg:g.copy_17bbfdd98a};
if(p=== -1)p=qi;
}
}else if(isNaN(min)||min>=max){
if(!A[qi]){
A[qi]={field:'minValue',msg:g.copy_232398a03b};
if(p=== -1)p=qi;
}
}
}
if(isNaN(_p)||_p<=0){
if(!A[qi]){
A[qi]={field:'weight',msg:C.unknownRatio.template.questionWeightInvalid};
if(p=== -1)p=qi;
}
}
if(q.question)questions.push(q);
}

if(!questions.length){
appToast.showToast({title:g.copy_d976fb44d6,icon:'none'});
return;
}

if(p>=0){
let err=A[p];
appToast.showModal({content:g.questionError(p+1,err.msg),showCancel:false});
this.setData({
questionValidationErrors:A,
expandedQuestionIndex:p,
templateQuestionScrollInto:'question-'+p
});
return;
}

this.setLoading('saveTemplate',true);
try{
const Q={
id:O.id,
name,
description,
questions
};
const _q=J.beginRequest(this,'templateSave');
let _r=Q;
let h=null;
while(true){
h=await this.callCloud('saveScoreTemplate',_r);
if(!J.isRequestCurrent(this,_q))return;
if(h.status!=='rescore_required')break;
const _s=h.impact||{};
const _17=await new Promise((_t)=>{
appToast.showModal({
title:C.rescoreRequiredTitle,
content:C.rescoreRequiredBody(_s),
confirmText:C.rescoreRequiredConfirm,
cancelText:_15.actions.cancel,
success:(_18)=>_t(!!_18.confirm),
fail:()=>_t(false)
});
});
if(!_17|| !J.isRequestCurrent(this,_q))return;
_r={
...Q,
confirmRescore:true,
rescoreToken:_s.rescoreToken
};
}

if(h.status!=='success'){
appToast.showToast({title:h.message||g.copy_215e3c57da,icon:'none'});
return;
}

if(typeof this.invalidateScoreResultsCache==='function')this.invalidateScoreResultsCache();
this.resetTemplateForm();
await this.loadTemplateList();
appToast.showToast({title:g.copy_743b13ea1b,icon:'success'});
}catch(error){
appToast.showToast({title:g.copy_215e3c57da,icon:'none'});
}finally{
this.setLoading('saveTemplate',false);
}
},

editTemplate(e){
const index=Number(e.currentTarget.dataset.index);
const P=this.data.templateList[index];
if(!P){
return;
}

if(!Array.isArray(P.questions)){
appToast.showModal({title:g.copy_44db0286b0,content:g.copy_d6b9c2f034,showCancel:false});
return;
}

const questions=(P.questions||[]).length
?(P.questions||[]).map((B)=>normalizeTemplateQuestionForForm(B))
:[createEmptyQuestion()];
this.setData({
templateForm:{
id:P.id,
name:P.name,
description:P.description||'',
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
const h=await this.callCloud('duplicateScoreTemplate',{id});
if(h.status!=='success'){
appToast.showToast({
title:h.message||g.copy_b433d31323,
icon:'none'
});
return;
}

await this.loadTemplateList();
appToast.showToast({
title:g.copy_e1035ed73b,
icon:'success'
});
}catch(error){
appToast.showToast({
title:g.copy_b433d31323,
icon:'none'
});
}finally{
this.setLoading('duplicateTemplate',false);
}
},



importTableTemplate(){
const I=this;
chooseTableFile(I.callCloud.bind(I)).then(function(_0){
if(!_0)return;

const u=_0.headers;
const _b=_0.rows;
if(_b.length===0&&u.length<=1){
appToast.showToast({title:g.copy_d2791c48ce,icon:'none'});
return;
}

const _c=(_0.fileName||'').replace(/\.(xlsx?|xls|csv)$/i,'');
if(_c){
const O=I.data.templateForm;
const w={};
if(!(O.name||'').trim())w['templateForm.name']=_c;
if(!(O.description||'').trim())w['templateForm.description']=_c;
if(Object.keys(w).length)I.setData(w);
}

const _u=_b.slice(0,5);

const l=I._buildTemplateCsvMapping(u);

const _19=u.map((_1a,idx)=>{
const _d=l[idx]||'';
const _1=TEMPLATE_CSV_FIELDS.find(f=>f.key===_d);
const _1b=_u.map(r=>(r[idx]||'').substring(0,30)).filter(s=>s);
return{
header:_1a,
fieldTypeLabel:_1?_1.label:'—',
sampleValue:_1b.slice(0,3).join(', ')||'—',
optionIndex:_d?TEMPLATE_CSV_FIELDS.findIndex(f=>f.key===_d)+1:0,
optionLabel:_1?_1.label:g.copy_26eba7c49d
};
});

const _1c=[g.copy_26eba7c49d].concat(TEMPLATE_CSV_FIELDS.map(f=>f.label));
I.setData({
showTemplateCsvDialog:true,
templateCsvHeaders:u,
templateCsvSamples:_u,
templateCsvMapping:l,
templateCsvFullRows:_b,
templateCsvReplaceMode:true,
templateCsvImportRows:_19,
templateCsvImportMappingLabels:_1c
});
}).catch(function(err){
if(err&&err.errMsg&&err.errMsg.indexOf('cancel')=== -1){
appToast.showToast({title:g.copy_03d69a9d28,icon:'none'});
}
});
},

_parseTemplateCsvLine(_e){
if(!_e&&_e!=='')return[];
const s=String(_e);
const h=[];
let R='';
let _f=false;
for(let i=0;i<s.length;i++){
const ch=s[i];
if(_f){
if(ch==='"'){
if(i+1<s.length&&s[i+1]==='"'){
R+='"';
i++;
}else{
_f=false;
}
}else{
R+=ch;
}
}else{
if(ch==='"'){
_f=true;
}else if(ch===','){
h.push(R);
R='';
}else{
R+=ch;
}
}
}
h.push(R);

if(h.length===1&&h[0].trim()==='')return[];
if(h.every(c=>c.trim()===''))return[];
return h;
},

_buildTemplateCsvMapping(u){
const l={};
const S=new Set();

for(let ci=0;ci<u.length;ci++){
const hdr=u[ci].toLowerCase().trim();
for(const field of TEMPLATE_CSV_FIELDS){
if(S.has(field.key))continue;
for(const alias of field.aliases){
if(hdr===alias.toLowerCase()){
l[ci]=field.key;
S.add(field.key);
break;
}
}
if(l[ci])break;
}
if(!l[ci]){

for(const field of TEMPLATE_CSV_FIELDS){
if(S.has(field.key))continue;
for(const alias of field.aliases){
if(hdr.indexOf(alias.toLowerCase())!== -1){
l[ci]=field.key;
S.add(field.key);
break;
}
}
if(l[ci])break;
}
}
}

for(let ci=0;ci<u.length;ci++){
if(l[ci])continue;
const hdr=u[ci].toLowerCase().trim();
if(!hdr)continue;
let _v=0;
let _2=null;
for(const field of TEMPLATE_CSV_FIELDS){
if(S.has(field.key))continue;
for(const alias of field.aliases){
const _g=_jaccardSimilarity(hdr,alias.toLowerCase());
if(_g>_v&&_g>=0.3){
_v=_g;
_2=field.key;
}
}
}
if(_2){
l[ci]=_2;
S.add(_2);
}
}
return l;

function _jaccardSimilarity(a,b){
if(!a|| !b)return 0;
const _w=new Set(a.split(''));
const _x=new Set(b.split(''));
const _1d=new Set([..._w,..._x]);
let _y=0;
for(const ch of _w){if(_x.has(ch))_y++;}
return _y/_1d.size;
}
},

onTemplateCsvMappingChange(e){
const idx=Number(e.currentTarget.dataset.index);
const _h=Number(e.detail.value);
const v=this.data.templateCsvImportRows.slice();
const l=Object.assign({},this.data.templateCsvMapping);
if(_h===0){

delete l[idx];
v[idx].optionIndex=0;
v[idx].optionLabel=g.copy_26eba7c49d;
v[idx].fieldTypeLabel='—';
}else{
const field=TEMPLATE_CSV_FIELDS[_h-1];
l[idx]=field.key;
v[idx].optionIndex=_h;
v[idx].optionLabel=field.label;
v[idx].fieldTypeLabel=field.label;
}
this.setData({
templateCsvMapping:l,
templateCsvImportRows:v
});
},

confirmTemplateCsvImport(){
const l=this.data.templateCsvMapping;
const v=this.data.templateCsvFullRows;
const _1e=this.data.templateCsvReplaceMode;


const Y={};
for(const ci in l){
Y[l[ci]]=Number(ci);
}

const _z=Y['question'];
if(_z==null){
appToast.showToast({title:g.copy_da19b42124,icon:'none'});
return;
}

const _3={
weight:'1',
allowUnknown:false,
scoreLabel:'',
minValue:'0',
startValue:'0',
maxValue:'10',
stepValue:'1'
};

const Z=[];
for(const row of v){
const _10=(row[_z]||'').trim();
if(!_10)continue;// Skip empty questions
const q=createEmptyQuestion();
q.question=_10;
for(const fk of['scoreLabel','minValue','startValue','maxValue','stepValue']){
const col=Y[fk];
if(col!=null){
const _11=(row[col]||'').trim();
if(_11){
q[fk]=_11;
}else{
q[fk]=_3[fk];
}
}else{
q[fk]=_3[fk];
}
}
const _12=Y.weight;
q.weight=_12==null?_3.weight:String(row[_12]||'').trim()||_3.weight;
const _13=Y.allowUnknown;
const _1f=_13==null?'':String(row[_13]||'').trim().toLowerCase();
q.allowUnknown=['1','true','yes',C.unknownRatio.template.csvYes].includes(_1f);
q.scoreInput=q.stepValue||'1';
q.scoreOptions=[];
applyTemplateQuestionScoreInput(q,q.scoreInput);
Z.push(q);
}

if(!Z.length){
appToast.showToast({title:g.copy_d1f2f20702,icon:'none'});
return;
}


this._flushQuestionInputs();

let _i;
if(_1e){
_i=Z;
}else{
_i=(this.data.templateForm.questions||[]).concat(Z);
}

this.setData({
showTemplateCsvDialog:false,
templateCsvHeaders:[],
templateCsvSamples:[],
templateCsvMapping:{},
templateCsvFullRows:[],
templateCsvImportRows:[],
templateForm:Object.assign({},this.data.templateForm,{questions:_i}),
expandedQuestionIndex:-1,
questionInputValues:{},
questionValidationErrors:{}
});

appToast.showToast({title:g.copy_4c8603086a+Z.length+g.copy_9ff661a507,icon:'success'});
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
appToast.showToast({title:g.copy_f35362f117,icon:'none'});
return;
}
const I=this;
appToast.showActionSheet({
itemList:[g.copy_7ffcbc33aa,g.copy_5503123f4c],
success:(res)=>{
const _1g=res.tapIndex===0?'csv':'excel';
const u=[
{key:'question',label:g.copy_1af596e2ba},
{key:'scoreLabel',label:g.copy_fd0da10351},
{key:'weight',label:C.unknownRatio.template.questionWeight},
{key:'allowUnknown',label:C.unknownRatio.template.allowUnknown},
{key:'minValue',label:g.copy_e24b33ba5f},
{key:'startValue',label:g.copy_4366ed3bb6},
{key:'maxValue',label:g.copy_8ca6566932},
{key:'stepValue',label:g.copy_4b62966880}
];
const v=questions.map(function(q){
return{
question:q.question||'',
scoreLabel:q.scoreLabel||'',
weight:q.weight||'1',
allowUnknown:q.allowUnknown===true?C.unknownRatio.template.csvYes:C.unknownRatio.template.csvNo,
minValue:q.minValue||'0',
startValue:q.startValue||'0',
maxValue:q.maxValue||'10',
stepValue:q.scoreMode==='invalid'?q.scoreInput
:(q.scoreOptions&&q.scoreOptions.length?q.scoreOptions.join(','):(q.stepValue||'1'))
};
});
if(_1g==='excel'){
I.callCloud('buildTableFile',{headers:u,rows:v,sheetName:g.copy_fac1711a09}).then(function(h){
if(h&&h.status==='success'&&h.fileBase64){
saveAndShareFile(h.fileBase64,g.copy_44db0286b0,'xlsx');
}else{
appToast.showToast({title:g.copy_2b61466286,icon:'none'});
}
}).catch(function(){
appToast.showToast({title:g.copy_2b61466286,icon:'none'});
});
}else{
saveAndShareFile(buildCsv(u,v),g.copy_44db0286b0,'csv');
}
}
});
},

startTemplateConfigDrag(e){
const index=Number(e.currentTarget.dataset.index);
const m=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!m||m.clientY==null|| !this.data.ruleForm.clauseTemplateConfigs[index])return;
const n=m.clientY;
this._templateConfigDragStartY=n;
const z=this._templateConfigDragState={currentIndex:index};
this._templateConfigEffectiveScrollTop=this.data.templateConfigScrollTop||0;
this.setData({dragActive:true,draggingClauseTemplateIndex:index,dragTemplateInsertIndex:index,dragTemplateGhostVisible:false});
let d=this;
wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(k){
if(d._templateConfigDragState===z&&k&&k.length){
d._templateConfigCardRects=k;
let o=k[index];
if(o){
d._templateConfigCardOriginalTop=o.top;
d._templateConfigCardLeft=o.left;
d._templateConfigCardWidth=o.width;
d._templateConfigFingerOffsetInCard=n-o.top;
d.setData({
dragTemplateGhostTop:o.top,
dragTemplateGhostLeft:o.left,
dragTemplateGhostWidth:o.width,
dragTemplateGhostVisible:true
});
}
}
}).exec();
wx.createSelectorQuery().in(this).select('.template-config-scroll').boundingClientRect(function(U){
if(d._templateConfigDragState===z&&U)d._templateConfigDragScrollRect=U;
}).exec();
},

onTemplateConfigDragMove(e){
const z=this._templateConfigDragState;
if(!z||this.data.draggingClauseTemplateIndex<0)return;
let m=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0]);
if(!m||m.clientY==null)return;
const n=m.clientY;
this._templateConfigDragLastY=n;
let d=this;
let now=Date.now();

let sr=this._templateConfigDragScrollRect;
if(sr){
let _8=sr.bottom-sr.top;
let E=Math.min(70,_8*0.22);
let V=sr.top+E;
let W=sr.bottom-E;
let F=0;
if(n<V){
let K=V-n;
let L=Math.min(K/E,3);
F= -Math.round(5*L);
}else if(n>W){
let K=n-W;
let L=Math.min(K/E,3);
F=Math.round(5*L);
}
if(F!==0){
d._templateConfigEffectiveScrollTop=Math.max(0,(d._templateConfigEffectiveScrollTop||0)+F);
}
}

if(d._templateConfigLastUpdateTime&&now-d._templateConfigLastUpdateTime<33)return;
d._templateConfigLastUpdateTime=now;

wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(k){
if(!k|| !k.length||d._templateConfigDragState!==z)return;
d._templateConfigCardRects=k;
let y=d._templateConfigDragLastY;
if(y==null)return;

let M=k.length;
for(let i=0;i<k.length;i++){
if(y<k[i].top+k[i].height/2){
M=i;
break;
}
}

let sr=d._templateConfigDragScrollRect;
let t;
if(d._templateConfigFingerOffsetInCard!=null){
t=y-d._templateConfigFingerOffsetInCard;
}else if(d._templateConfigCardOriginalTop!=null&&d._templateConfigDragStartY!=null){
t=d._templateConfigCardOriginalTop+(y-d._templateConfigDragStartY);
}
if(sr){
let X=k[d._templateConfigDragState.currentIndex];
let _9=X?X.height:60;
t=Math.max(sr.top,Math.min(sr.bottom-_9,t));
}

let x={};
if(M!==d.data.dragTemplateInsertIndex)x.dragTemplateInsertIndex=M;
if(t!==d.data.dragTemplateGhostTop)x.dragTemplateGhostTop=t;
if(d._templateConfigEffectiveScrollTop!=null)x.templateConfigScrollTop=d._templateConfigEffectiveScrollTop;
if(Object.keys(x).length)d.setData(x);
}).exec();
},

endTemplateConfigDrag(e){
const z=this._templateConfigDragState;
if(!z)return;
const _4=z.currentIndex;
const _j=this.data.dragTemplateInsertIndex;
const to=_j>_4?_j-1:_j;
const _k=this.data.ruleForm.clauseTemplateConfigs;
const _1h=(!e||e.type!=='touchcancel')&&to!==_4&&_k[_4]&&_k[to]
?this.buildClauseTemplateListPatch(moveItem(_k,_4,to)):{};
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
this.setData({..._1h,dragActive:false,draggingClauseTemplateIndex:-1,dragTemplateInsertIndex:-1,dragTemplateGhostVisible:false});
},

onTemplateConfigDragCancel(){
this.endTemplateConfigDrag({type:'touchcancel'});
},

deleteTemplate(e){
const{id}=e.currentTarget.dataset;
appToast.showModal({
title:g.copy_697796da96,
content:g.copy_4e5413a807,
success:async(res)=>{
if(!res.confirm){
return;
}

try{
const h=await this.callCloud('deleteScoreTemplate',{id});
if(h.status!=='success'){
appToast.showToast({
title:h.message||g.copy_076bb5d383,
icon:'none'
});
return;
}

await this.loadTemplateList();
appToast.showToast({
title:g.copy_cf540b4349,
icon:'success'
});
}catch(error){
appToast.showToast({
title:g.copy_076bb5d383,
icon:'none'
});
}
}
});
}
}
});
