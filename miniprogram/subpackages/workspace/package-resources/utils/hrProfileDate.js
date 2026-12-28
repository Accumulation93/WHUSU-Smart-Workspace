
const{createHrProfileDate}=require('./hrProfileDateRules');
const{getSystemTimezoneConfig}=require('../../../../utils/dateTime');

module.exports=createHrProfileDate(getSystemTimezoneConfig);
