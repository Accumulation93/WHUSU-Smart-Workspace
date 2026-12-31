'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const copy = require('../../shared/locales/zh-CN/identityCard');
async function main() {
  let definition, responder, orgId='a', role='user', canManage=false, accessError=false;
  const orgSession = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../miniprogram/utils/orgSession.js'), 'utf8'), {
    module: orgSession, require: () => ({}),
    getApp: () => ({ globalData: { __authSessionSnapshot: { token: 'session', orgId, role, contextId: role + orgId } } })
  });
  const timers = new Map();
  const calls=[],writes=[],removed=[],issues=[],routes=[];
  const sandbox = { Page(value){definition=value;}, wx:{env:{USER_DATA_PATH:'/private'},getAccountInfoSync:()=>({miniProgram:{envVersion:'develop'}}),getFileSystemManager:()=>({writeFile(options){writes.push(options);options.success();},unlink(options){removed.push(options.filePath);}})},
    require(name){
      if (name.endsWith('/operationEvents')) return require('../../miniprogram/utils/operationEvents');
      if(name.endsWith('/actionFeedback')) return reason => { issues.push(reason); };
      if(name.endsWith('/identityCard')) return copy;
      if(name.endsWith('/home')) return require('../../shared/locales/zh-CN/home');
      if(name.endsWith('/trustedNavigation')) return {reLaunchTrustedRoute: url => routes.push(url)};
      if(name.endsWith('/authorization')) return require('../../shared/locales/zh-CN/authorization');
      if(name.endsWith('/authorizationAccess')) return {readCurrentAuthorizationAccess: async()=>{
        if (accessError) throw new Error('offline');
        return {grantedCapabilities:canManage?['identity.cardPolicy.read']:[]};
      }};
      if(name.endsWith('/common')) return {brandName:'brand'};
      if(name.endsWith('/workspace-hero')) return require('../../shared/locales/zh-CN/generated/components/workspace-hero/workspace-hero');
      if(name.endsWith('/eventBus')) return {on(){},off(){}};
      if(name.endsWith('/navigationBarMetrics')) return {getNavigationBarMetrics:()=>({totalHeight:50})};
      if(name.endsWith('/orgSession')) return orgSession.exports;
      if(name.endsWith('/dateTime')) return {formatDetailTime:value=>String(value)};
      if(name.endsWith('/api')) return {callFunction(options){calls.push(options);return responder(options);},
        createResultError: (result, fallback) => new Error(fallback), getErrorText: (error, fallback) => fallback};
      if(name.endsWith('/fileIO')) return {outputFile: async options => options};
      throw new Error(name);
    }, Date, Promise, setInterval(fn){const id=timers.size+1;timers.set(id,fn);return id;},clearInterval(id){timers.delete(id);} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../miniprogram/subpackages/org/pages/identityCard/identityCard.js'),'utf8'),sandbox);
  const page=Object.assign({},definition,{data:{...definition.data},setData(values){Object.assign(this.data,values);}});
  page.onLoad({});
  const person = {name:'person',stateCode:'active',state:'untrusted',positionFacts:{role:'user',hasAssignment:true,assignmentLabel:'position'}};
  responder=async options=>options.name==='getMyIdentityCard'?{status:'success',valid:true,card:person}:{status:'success',valid:true,card:person,image:'data:image/jpeg;base64,/9j/'};
  await page.load();
  assert.equal(page.data.card.state,copy.active); assert.equal(page.data.card.position,'position');
  assert.equal(timers.size,1); assert(page.data.currentTimeText);
  role='admin'; await page.load(); assert.equal(page.data.heroTone,'admin'); assert.equal(timers.size,1);
  assert.equal(calls[1].data.envVersion,'develop'); assert.equal(writes[0].encoding,'base64'); assert.equal(writes[0].data,'/9j/'); assert(page.data.image.endsWith('.jpg'));
  page.switchCode({currentTarget:{dataset:{mode:'miniProgram'}}}); assert.equal(page.data.image,page.data.miniProgramImage);
  assert.equal(page.data.codeMode, 'miniProgram');
  page.switchCode({currentTarget:{dataset:{mode:'verification'}}});
  assert.equal(page.data.codeMode, 'verification');
  assert.equal(page.data.image, page.data.verificationImage);
  page.onHide(); assert.equal(page.data.image,''); assert.equal(removed.length,4); assert.equal(timers.size,0);
  page.onLoad({scene:'a'.repeat(32)}); calls.length=0;
  responder=async()=>({status:'success',valid:true,card:{name:'public'}});
  await page.load(); assert.equal(calls.length,1); assert.equal(calls[0].name,'verifyIdentityCard'); assert.equal(page.data.card.name,'public');
  assert.equal(timers.size,1);
  const checkedTime=page.data.checkedAtText;
  const readsBeforeTick=calls.length;
  [...timers.values()][0]();
  assert.equal(page.data.checkedAtText,checkedTime); assert.equal(calls.length,readsBeforeTick);
  let release;
  responder=()=>new Promise(resolve=>{release=resolve;});
  const pending=page.load(); page.onHide(); release({status:'success',valid:true,card:{name:'late'}}); await pending; assert.equal(page.data.card,null);
  page.onLoad({area:'management'}); calls.length=0;
  accessError=true;
  await page.load();
  assert.equal(page.data.policyNotice,copy.management.loadFailed);
  assert.equal(page.data.policyDenied,false);
  assert.equal(page.data.policyAllowed,false);
  assert.equal(page.data.policyLoading,false);
  assert.deepEqual(issues,['read']);
  accessError=false;
  await page.loadPolicy();
  assert.equal(page.data.policyNotice,'');
  assert.equal(page.data.policyAllowed,false);
  assert.equal(page.data.policyDenied,true);
  page.goPortal();
  assert.deepEqual(routes,['/subpackages/main/pages/portal/portal']);
  assert.equal(calls.length,0);
  canManage=true;
  responder=async()=>{throw Object.assign(new Error('revoked'), {statusCode:403});};
  await page.loadPolicy();
  assert.equal(page.data.policyDenied,true);
  assert.equal(page.data.policyAllowed,false);
  assert.equal(page.data.policyNotice,'');
  calls.length=0;
  responder=async options=>options.name==='getIdentityCardPolicy'
    ?{status:'success',canUpdate:true,policy:{version:0,issueEnabled:true,publicVerificationEnabled:true}}
    :{status:'success',canUpdate:true,policy:{version:1,issueEnabled:true,publicVerificationEnabled:false}};
  await page.loadPolicy();
  assert.equal(page.data.policyDenied,false);
  assert.equal(calls[0].name,'getIdentityCardPolicy');
  assert.equal(calls.length,1);
  page.changePolicy({currentTarget:{dataset:{key:'publicVerificationEnabled'}},detail:{value:false}});
  await page.savePolicy();
  assert.equal(calls[1].name,'saveIdentityCardPolicy');
  assert.equal(calls[1].data.expectedVersion,0);
  assert.equal(calls[1].data.publicVerificationEnabled,false);
  assert.equal(page.data.policy.version,1);
  assert.equal(page.data.policyDirty,false);
  page.data.canUpdatePolicy=false;
  page.changePolicy({currentTarget:{dataset:{key:'publicVerificationEnabled'}},detail:{value:true}});
  assert.deepEqual(issues,['read','forbidden']);
  assert.equal(page.data.policy.publicVerificationEnabled,false);
  assert.equal(calls.length,2);
  page.onUnload();
  page.onLoad({});
  role = 'user';
  canManage = false;
  responder = async () => ({ status: 'success', valid: true, codeDisabledByPolicy: true,
    card: { stateCode: 'no_position', positionFacts: { role: 'user', hasAssignment: false } } });
  await page.load();
  assert.equal(page.data.card.position, copy.noPosition);
  assert.equal(page.data.card.positionIsState, true);
  assert.equal(page.data.card.state, copy.noPosition);
  const template = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org/pages/identityCard/identityCard.wxml'), 'utf8');
  const denied = template.indexOf('wx:elif="{{managementOnly && (policyDenied || notice)}}"');
  const failed = template.indexOf('wx:elif="{{policyNotice}}"');
  assert.ok(denied >= 0 && failed > denied);
  assert.ok(template.slice(denied, failed).includes('bindtap="goPortal"'));
  assert.ok(!template.slice(denied, failed).includes('bindtap="loadPolicy"'));
  assert.ok(template.slice(failed).includes('bindtap="loadPolicy"'));
  assert.ok(template.includes('wx:if="{{!publicView && card.state && !card.positionIsState}}"'));
  const style = fs.readFileSync(path.join(__dirname, '../../miniprogram/subpackages/org/pages/identityCard/identityCard.wxss'), 'utf8');
  for (const mode of ['verification', 'miniProgram']) {
    assert.ok(template.includes(`identity-code-tab ui-choice {{codeMode === '${mode}' ? 'is-selected' : ''}}`));
    assert.ok(template.includes(`aria-pressed="{{codeMode === '${mode}'}}"`));
  }
  assert.ok(!template.includes('identity-code-tab-active') && !style.includes('identity-code-tab-active'));
  for (const [, rule] of style.matchAll(/\.identity-code-tab\b[^{]*\{([^}]+)\}/g)) {
    assert.doesNotMatch(rule, /(?:^|;)\s*(?:background[\w-]*|border(?:-color)?|box-shadow|color|font-weight)\s*:/);
  }
  responder = async () => ({ status: 'success', valid: true, codeDisabledByPolicy: true, card: person });
  await page.load();
  assert.equal(page.data.card.positionIsState, false);
  assert.equal(page.data.card.state, copy.active);
  page.onUnload();

  // 本人身份卡和管理设置同时可见，模拟真实组织请求分组、刷新及迟到的响应。
  canManage = true;
  role = 'admin';
  page.onLoad({});
  const policy = { version: 5, issueEnabled: true, publicVerificationEnabled: true };
  const change = (key, value) => page.changePolicy({ currentTarget: { dataset: { key } }, detail: { value } });
  const count = name => calls.filter(call => call.name === name).length;
  const image = { status: 'success', valid: true, card: person, image: 'data:image/png;base64,iVBORw==' };
  let delayedCode, delayedSave, failRead = false;
  responder = async ({ name, data }) => {
    if (name === 'getMyIdentityCard') {
      if (failRead) throw new Error('offline');
      return { status: 'success', card: person, valid: true,
        codeDisabledByPolicy: !policy.issueEnabled || !policy.publicVerificationEnabled };
    }
    if (name === 'createMyIdentityCardCode') return delayedCode || image;
    if (name === 'saveIdentityCardPolicy') {
      if (delayedSave) return delayedSave;
      assert.equal(data.expectedVersion, policy.version);
      Object.assign(policy, { version: policy.version + 1, issueEnabled: data.issueEnabled,
        publicVerificationEnabled: data.publicVerificationEnabled });
    } else assert.equal(name, 'getIdentityCardPolicy');
    return { status: 'success', policy: { ...policy }, canUpdate: true };
  };
  await page.load();
  const initialPolicyReads = count('getIdentityCardPolicy');
  change('publicVerificationEnabled', false);
  await page.load();
  assert.equal(page.data.policy.publicVerificationEnabled, false);
  assert.equal(page.data.policyDirty, true);
  assert.equal(count('getIdentityCardPolicy'), initialPolicyReads);
  const returnFromPreview = async () => {
    await page.showOriginal();
    page.onHide();
    assert.equal(page.data.image, '');
    assert.equal(page.data.policy, null);
    page.onShow();
    await new Promise(resolve => setImmediate(resolve));
  };
  await returnFromPreview();
  assert.equal(page.data.policyDirty, true);
  assert.equal(page.data.policy.publicVerificationEnabled, false);
  policy.version++;
  await returnFromPreview();
  assert.equal(page.data.policyDirty, false);
  assert.equal(page.data.policy.publicVerificationEnabled, true);
  assert.equal(page.data.policyNotice, require('../../shared/locales/zh-CN/authorization').conflict);
  change('publicVerificationEnabled', false);
  canManage = false;
  await returnFromPreview();
  assert.equal(page.data.policy, null);
  assert.equal(page.data.canUpdatePolicy, false);
  canManage = true;
  await page.loadPolicy();
  assert.equal(page.data.policyDirty, false);
  change('publicVerificationEnabled', false);
  const originalPaths = [page.data.verificationImage, page.data.miniProgramImage];
  assert.ok(originalPaths.every(Boolean));
  await page.showOriginal();
  await page.savePolicy();
  assert.equal(page.data.policyNotice, copy.management.saved);
  assert.equal(page.data.policyDirty, false);
  assert.equal(page.data.notice, copy.codeDisabledByPolicy);
  assert.equal(page.data.card.name, person.name);
  assert.ok(originalPaths.every(file => removed.includes(file)));
  assert.equal(page.data.image + page.data.verificationImage + page.data.miniProgramImage, '');
  assert.equal(page.showOriginal(), undefined);
  change('publicVerificationEnabled', true);
  await page.savePolicy();
  assert.ok(page.data.image && page.data.image !== originalPaths[0]);
  assert.equal(page.data.notice, '');
  const oldImage = page.data.image;
  const issued = count('createMyIdentityCardCode');
  change('issueEnabled', false);
  await page.savePolicy();
  assert.equal(page.data.image, oldImage);
  assert.equal(page.data.notice, '');
  assert.equal(count('createMyIdentityCardCode'), issued);
  assert.equal((await page.showOriginal()).filePath, oldImage);

  failRead = true;
  change('issueEnabled', true);
  await page.savePolicy();
  assert.equal(page.data.policyNotice, copy.management.saved);
  assert.equal(page.data.notice, copy.failure);
  assert.equal(page.data.policy.version, policy.version);
  assert.equal(page.data.policySaving, false);
  assert.equal(page.data.policyDirty, false);
  assert.equal(page.data.image, '');
  failRead = false;
  const saves = count('saveIdentityCardPolicy');
  await page.load();
  assert.ok(page.data.image);
  assert.equal(count('saveIdentityCardPolicy'), saves);

  delayedCode = new Promise(resolve => { release = resolve; });
  const reading = page.load();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(page.data.qrLoading, true);
  const initialWrites = writes.length;
  change('publicVerificationEnabled', false);
  await page.savePolicy();
  release(image);
  await reading;
  assert.equal(page.data.image, '');
  assert.equal(writes.length, initialWrites);
  assert.equal(page.data.notice, copy.codeDisabledByPolicy);
  assert.equal(timers.size, 1);
  delayedCode = null;

  change('publicVerificationEnabled', true);
  delayedSave = new Promise(resolve => { release = resolve; });
  const saving = page.savePolicy();
  assert.equal(page.data.policySaving, true);
  orgId = 'b';
  canManage = false;
  await page.load();
  release({ status: 'success', policy: { ...policy, publicVerificationEnabled: true }, canUpdate: true });
  await saving;
  assert.equal(page.data.policy, null);
  assert.equal(page.data.policyNotice, '');
  assert.equal(page.data.policyDirty, false);
  assert.equal(page.data.policySaving, false);
  assert.equal(page.data.canUpdatePolicy, false);
  assert.equal(page.data.image, '');
  page.onUnload();
  assert.equal(timers.size, 0);
  console.log('PASS 小程序身份卡匿名核验、开发版参数、JPEG本地成图、离页清图、迟到响应及无浏览器宿主运行');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
