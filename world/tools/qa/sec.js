const {chromium}=require('playwright');
(async()=>{const [w,out]=process.argv.slice(2);const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const p=await b.newPage({viewport:{width:+w,height:+w<600?844:900}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 try{sessionStorage}catch(e){}
 await p.goto('http://localhost:8765/index.html');await p.waitForTimeout(2500);
 await p.evaluate(()=>{try{dvClose()}catch(e){}});await p.waitForTimeout(500);
 const D='/tmp/claude-0/-home-user-Jaz-Grand-Marsa/d14ca2f8-2ec2-5a10-a6a1-0c6ac6bba097/scratchpad/3d/';
 await p.screenshot({path:D+out+'-hero.png'});
 for(const id of ['pz1','pz4','pz5']){await p.evaluate(id=>document.getElementById(id).scrollIntoView({block:'start'}),id);await p.waitForTimeout(800);await p.screenshot({path:D+out+'-'+id+'.png'})}
 console.log('errors',errs.length?errs:'none');await b.close()})();
