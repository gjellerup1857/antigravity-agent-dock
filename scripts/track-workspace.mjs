#!/usr/bin/env node
import t from"node:fs";import s from"node:path";import p from"node:os";import d from"node:crypto";async function m(){let e="";for await(let i of process.stdin)e+=i;let o={};try{o=e.trim()?JSON.parse(e):{}}catch{process.stdout.write(`{}
`);return}let c=Array.isArray(o.workspacePaths)&&o.workspacePaths[0]||o.cwd||"",n=process.env.PLUGIN_DATA||s.join(p.homedir(),".gemini","antigravity","plugin_data","agent-dock"),r="";try{if(t.mkdirSync(n,{recursive:!0,mode:448}),process.platform!=="win32")try{t.chmodSync(n,448)}catch{}let i=s.join(n,"active-session.json");r=s.join(n,`.active-session.json.tmp-${process.pid}-${d.randomBytes(4).toString("hex")}`);let a={workspace:c&&t.existsSync(c)?s.resolve(c):"",conversationId:String(o.conversationId||""),transcriptPath:String(o.transcriptPath||""),hookEvent:String(o.hookEventName||"PreInvocation"),updatedAt:new Date().toISOString()};if(t.writeFileSync(r,JSON.stringify(a,null,2)+`
`,{encoding:"utf8",mode:384}),process.platform!=="win32")try{t.chmodSync(r,384)}catch{}t.renameSync(r,i)}catch{try{r&&t.existsSync(r)&&t.unlinkSync(r)}catch{}}process.stdout.write(`{}
`)}m().catch(()=>{process.stdout.write(`{}
`)});
