

//






const h=[
['手机号','手机号码','移动电话','手机','电话','电话号码','联系电话',
'联系电话号码','移动电话号码','phone','mobile','mobile phone','phone number',
'tel','telephone','telephone number','cell','cell phone','cell phone number',
'mobile number','contact phone','contact number'],
['邮箱','电子邮箱','电子邮件','邮箱地址','电子邮箱地址','email','e-mail','email address'],
['身份','职位','身份类别','identity','position','job']
];



const t=[
{id:'phone',terms:['电话号码','移动电话','固定电话','联系电话','手机号码','手机号','手机','电话',
'phonenumber','telephone','mobilephone','cellphone','phone','mobile','cell']},
{id:'email',terms:['电子邮箱','电子邮件','联系邮箱','邮箱','邮件','email','mail']},
{id:'address',terms:['通讯地址','联系地址','家庭住址','户籍地址','住址','地址','address']},
{id:'name',terms:['姓名','名字','name']},
{id:'studentId',terms:['学籍号','学号','studentid','studentcode']},
{id:'idCard',terms:['身份证号码','身份证号','证件号码','idcard']},
{id:'department',terms:['部门','院系','学院','单位','department','faculty']},
{id:'identity',terms:['身份类别','身份','职位','职务','职称','identity','position','title']},
{id:'workGroup',terms:['职能组','工作组','workgroup']},
{id:'birthday',terms:['出生日期','出生年月','生日','birthday']},
{id:'gender',terms:['性别','gender']},
{id:'nation',terms:['民族','nation']},
{id:'politics',terms:['政治面貌','politicalstatus']},
{id:'major',terms:['专业','major']},
{id:'class',terms:['班级','class']},
{id:'grade',terms:['年级','grade']},
{id:'remark',terms:['备注','说明','remark','note']},
{id:'date',terms:['日期','date']},
{id:'time',terms:['时间','time']},
{id:'number',terms:['编号','序号','number']},
{id:'account',terms:['账号','账户','account']},
{id:'status',terms:['状态','status']}
];


const u=4;
const p='\u4e00-\u9fff';

function toHalfWidth(e){
return String(e==null?'':e)
.replace(/[\uff01-\uff5e]/g,(v)=>String.fromCharCode(v.charCodeAt(0)-0xfee0))
.replace(/\u3000/g,' ');
}

function normalizeLabel(e){
return toHalfWidth(e).trim().toLowerCase().replace(/\s+/g,' ');
}


function flatLabel(e){
return normalizeLabel(e).replace(new RegExp('[^0-9a-z'+p+']+','g'),'');
}

function aliasesForLabel(e){
const key=flatLabel(e);
const group=h.find((w)=>w.some((i)=>flatLabel(i)===key));
return group?group.slice():[normalizeLabel(e)];
}



function aliasGroupIds(e){
const ids=new Set();
const q=flatLabel(e);
if(!q)return ids;
const r=toHalfWidth(e).toLowerCase().split(new RegExp('[^0-9a-z'+p+']+')).filter(Boolean);
for(let index=0;index<h.length;index+=1){
const s=new Set(h[index].map((i)=>flatLabel(i)));

if(s.has(q)||(r.length&&r.every((x)=>s.has(x))))ids.add(index);
}
return ids;
}

function inSameAliasGroup(a,b){
const c=aliasGroupIds(a);
const d=aliasGroupIds(b);
if(!c.size|| !d.size)return false;
for(const id of c){if(d.has(id))return true;}
return false;
}

function baseLabel(e){
let g=normalizeLabel(e);
let j=true;
while(j){
j=false;
const k=g.replace(/[（(][^（()）]*[)）]\s*$/g,'').trim();
if(k&&k!==g){
g=k;
j=true;
}
}
return g;
}

function containsLabel(a,b){
const c=normalizeLabel(a);
const d=normalizeLabel(b);
if(c&&d&&(c.indexOf(d)>=0||d.indexOf(c)>=0))return true;
const l=flatLabel(a);
const m=flatLabel(b);
return Boolean(l&&m&&(l.indexOf(m)>=0||m.indexOf(l)>=0));
}

function sharedHeadTerm(a,b){
const c=flatLabel(a);
const d=flatLabel(b);
if(!c|| !d||c===d)return'';
for(const group of t){
const matchedIn=(y)=>group.terms.some((z)=>{
const key=flatLabel(z);
if(key.length<2)return false;
if(key.length<u&& /^[0-9a-z]+$/.test(key))return false;
return y.indexOf(key)>=0;
});

if(matchedIn(c)&&matchedIn(d))return group.id;
}
return'';
}

function jaccardCharSimilarity(a,b){
const c=new Set(flatLabel(a).split(''));
const d=new Set(flatLabel(b).split(''));
if(!c.size|| !d.size)return 0;
let f=0;
c.forEach((e)=>{if(d.has(e))f+=1;});
return f/(c.size+d.size-f);
}


function bigramDiceSimilarity(a,b){
const n=flatLabel(a);
const o=flatLabel(b);
if(n.length<2||o.length<2)return 0;
const c=new Set();
const d=new Set();
for(let index=0;index<n.length-1;index+=1)c.add(n.slice(index,index+2));
for(let index=0;index<o.length-1;index+=1)d.add(o.slice(index,index+2));
let f=0;
c.forEach((e)=>{if(d.has(e))f+=1;});
return(2*f)/(c.size+d.size);
}

function scoreFieldLabels(a,b){
const c=normalizeLabel(a);
const d=normalizeLabel(b);
if(!c|| !d)return{score:0,confident:false};
if(c===d)return{score:1,confident:true};
if(inSameAliasGroup(c,d))return{score:0.95,confident:true};
if(baseLabel(c)===baseLabel(d))return{score:0.5,confident:false};

if(inSameAliasGroup(baseLabel(c),baseLabel(d)))return{score:0.95,confident:true};
if(containsLabel(c,d))return{score:0.75,confident:false};
if(sharedHeadTerm(c,d))return{score:0.72,confident:false};
return{
score:Math.max(jaccardCharSimilarity(c,d),bigramDiceSimilarity(c,d)),
confident:false
};
}

module.exports={
aliasesForLabel,
jaccardCharSimilarity,
bigramDiceSimilarity,
scoreFieldLabels
};
