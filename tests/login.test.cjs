const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../assets/app.js'),'utf8');
const start=source.indexOf('  function localTestLogin()');
const finish=source.indexOf('  var lastLoginAt',start);
const el={loginBtn:{disabled:false},loginName:{value:''},loginPwd:{value:''},login:{classList:{add(){},remove(){}}},loginPwd2:{},loginPwd2Wrap:{},loginTitle:{},loginSub:{},loginBack:{},loginTip:{}};
let entered=0, saved=null, hash='', member={id:1,name:'TEST_MEMBER_001',pwdHash:''}, lastToast='';
const c=vm.createContext({location:{protocol:'file:',hostname:''},$:id=>el[id],validPwd:p=>/^\d{4,16}$/.test(p),pwdHash:async(n,p)=>n+':'+p,adminPwdHash:()=>hash,adminName:()=>'admin',mainAdminName:'admin',isMainSpace:()=>true,ensureAdminMember:async()=>{},saveSession:a=>{saved=a;},enterApp:()=>{entered++;},toast:t=>{lastToast=t;},errText:String,memberByName:n=>n===member.name?member:null,db:{from:()=>({select:()=>({eq:async()=>({data:[]})})})},unwrap:r=>r.data,setTimeout:f=>f(),document:{body:{classList:{add(){},remove(){}}}}});
vm.runInContext(source.slice(start,finish),c);
async function login(n,p){el.loginName.value=n;el.loginPwd.value=p;const before=entered;await c.doLogin();return entered===before+1;}
(async()=>{
 c.showLogin('admin','login');assert.equal(el.loginPwd.value,'1234');assert.equal(el.loginPwd2Wrap.hidden,true);
 assert.equal(await login('admin','1234'),true);assert.equal(saved.role,'admin');
 assert.equal(await login('admin','5678'),true);
 assert.equal(await login('TEST_MEMBER_001','1234'),true);assert.equal(saved.role,'member');
 assert.equal(await login('TEST_MEMBER_001','5678'),true);
 assert.equal(await login('不存在','1234'),false);
 assert.equal(await login('admin','12'),false);
 hash='admin:6789';assert.equal(await login('admin','1234'),false);assert.equal(await login('admin','6789'),true);hash='';
 member.pwdHash='TEST_MEMBER_001:4567';assert.equal(await login('TEST_MEMBER_001','1234'),false);assert.equal(await login('TEST_MEMBER_001','4567'),true);
 c.location={protocol:'https:',hostname:'example.com'};assert.equal(await login('admin','1234'),false);
 console.log('Login flow tests passed: admin, member, default, alternate numeric, changed password, missing name, nonlocal rejection, no confirmation.');
})().catch(e=>{console.error(e);process.exit(1)});
