const {chromium}=require('playwright');
(async()=>{const [url,out,w]=process.argv.slice(2);const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const p=await b.newPage({viewport:{width:+(w||390),height:844}});const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(url);await p.waitForTimeout(3000);
 for(let y=0;y<30000;y+=700){await p.evaluate(y=>scrollTo(0,y),y);await p.waitForTimeout(150)}
 await p.evaluate(()=>scrollTo(0,0));await p.waitForTimeout(1000);
 const H=await p.evaluate(()=>document.documentElement.scrollHeight);console.log('height',H);
 await p.screenshot({path:out,fullPage:true});console.log('errors',errs);await b.close()})();
