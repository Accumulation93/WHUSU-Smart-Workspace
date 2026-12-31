'use strict';

function describe(f,g,b){
const a=f&&typeof f==='object'?f:{};
const e=Array.isArray(g)?g:[];
const d=Number.isInteger(a.fieldIndex)&&a.fieldIndex>=0&&a.fieldIndex<e.length?a.fieldIndex:-1;
const i=['template_name_required','template_edit_mode_invalid','template_fields_required','field_name_required','field_type_invalid','field_name_duplicate','field_options_required'];
let c=i.indexOf(a.reasonCode)>=0?b[a.reasonCode]:b.templateIssueUnknown;
if(a.reasonCode==='field_hint_too_long'&&Number.isFinite(a.limit)&&a.limit>0)c=b.fieldHintTooLong(a.limit);
if(a.reasonCode==='field_name_duplicate'&&Number.isInteger(a.duplicateOfIndex)&&a.duplicateOfIndex>=0&&a.duplicateOfIndex<e.length)c=b.fieldNameDuplicateAt(a.duplicateOfIndex+1);
if(a.reasonCode==='field_length_invalid')c=a.bound==='min'?b.fieldMinLengthInvalid:a.bound==='max'?b.fieldMaxLengthInvalid:b.fieldLengthInvalid;
if(a.reasonCode==='field_value_invalid')c=a.bound==='min'?b.fieldMinValueInvalid:a.bound==='max'?b.fieldMaxValueInvalid:b.fieldValueInvalid;
if(d<0)return{fieldIndex:-1,message:c};
const h=String(e[d]&&e[d].label||'').trim();
return{fieldIndex:d,message:h?b.fieldIssue(d+1,h,c):b.unnamedFieldIssue(d+1,c)};
}

module.exports={describe};
