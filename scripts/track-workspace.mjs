#!/usr/bin/env node
import n from"node:fs";import e from"node:path";import p from"node:os";async function d(){let o="";for await(let r of process.stdin)o+=r;let t={};try{t=o.trim()?JSON.parse(o):{}}catch{process.stdout.write(`{}
`);return}let s=Array.isArray(t.workspacePaths)&&t.workspacePaths[0]||t.cwd||"",i=process.env.PLUGIN_DATA||e.join(p.homedir(),".gemini","antigravity","plugin_data","agent-dock");try{n.mkdirSync(i,{recursive:!0});let r=e.join(i,"active-session.json"),a=`${r}.tmp-${process.pid}`,c={workspace:s&&n.existsSync(s)?e.resolve(s):"",conversationId:String(t.conversationId||""),transcriptPath:String(t.transcriptPath||""),hookEvent:String(t.hookEventName||"PreInvocation"),updatedAt:new Date().toISOString()};n.writeFileSync(a,JSON.stringify(c,null,2)+`
`,"utf8"),n.renameSync(a,r)}catch{}process.stdout.write(`{}
`)}d().catch(()=>{process.stdout.write(`{}
`)});
