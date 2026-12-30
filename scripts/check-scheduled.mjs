// Ask YouTube and Facebook what they have scheduled: node scripts/check-scheduled.mjs 7 8
// (YouTube does not return the AI label here; youtube-upload.mjs sets it on every upload.)
import {readFile} from 'node:fs/promises';import {accessToken} from './lib/youtube.mjs';import {facebookVideoStatus} from '../lib/meta.mjs';
const v=JSON.parse(await readFile('data/videos.json'));const m=JSON.parse(await readFile('.secrets/meta.json'));const t=await accessToken();
for(const d of process.argv.slice(2)){const id=v[d].platforms.youtube.url.split('/').pop();
const y=(await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status,snippet,processingDetails&id=${id}`,{headers:{authorization:`Bearer ${t}`}})).json()).items?.[0];
console.log(d,'YT',y?.snippet.title,'|',y?.status.publishAt,y?.status.uploadStatus,'AI label',y?.status.containsSyntheticMedia,'kids',y?.status.madeForKids);
console.log(d,'FB',JSON.stringify((await facebookVideoStatus(m.page.token,v[d].platforms.facebook.videoId)).status??{}).slice(0,400));}
