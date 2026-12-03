import {readFile,writeFile,cp,mkdir,readdir} from 'node:fs/promises';
import {join,relative,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pastWinnersSection} from './past-winners.mjs';
import {videoSections} from './videos.mjs';
import {applyLayout} from './layout.mjs';
import {addCanonical} from './discoverability.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=join(root,'public');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ics':'text/calendar; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.vtt':'text/vtt; charset=utf-8'};
const assets={};
async function collect(dir){
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const file=join(dir,entry.name);
    if(entry.isDirectory()){await collect(file);continue;}
    const ext=extname(file), type=types[ext];
    if(/^\.(mp4|mov|webm|m4v)$/i.test(ext))throw Error('Video files are not packed into the site ('+relative(source,file)+'). Host the video elsewhere and put its https:// address in config/videos.json.');
    if(!type)throw Error('Unknown static file type: '+ext);
    const text=type.startsWith('text/')||ext==='.svg';
    const url='/'+relative(source,file).split('\\').join('/');
    assets[url]=[type,text?(await readFile(file,'utf8')):(await readFile(file)).toString('base64'),text];
  }
}
await collect(source);
// Past winners are published from config/past-winners.json only when each has a photo, a credit and a permission record.
const home = assets['/index.html'];
if (!home[1].includes('<!-- past-winners -->')) throw Error('The homepage is missing its <!-- past-winners --> marker');
const winnerGallery = await pastWinnersSection(root, process.env.QOQ_PAST_WINNERS_CONFIG || undefined);
home[1] = home[1].replace('<!-- past-winners -->', winnerGallery);
// Videos are linked from their host only once config/videos.json gives an address; otherwise their markers vanish.
const videos = await videoSections(root, process.env.QOQ_VIDEOS_CONFIG || undefined, {allowLocal: process.env.QOQ_ALLOW_LOCAL_MEDIA === 'yes'});
for (const [name, marker] of [['screening', '/schedule/index.html'], ['anthem', '/index.html']]) {
  if (!assets[marker][1].includes('<!-- video:' + name + ' -->')) throw Error(marker + ' is missing its <!-- video:' + name + ' --> marker');
  assets[marker][1] = assets[marker][1].replace('<!-- video:' + name + ' -->', videos[name] || '');
}
// Shared header, menu and footer for every public page that carries the layout markers.
for (const [url, asset] of Object.entries(assets)) {
  if (!url.endsWith('.html')) continue;
  const route = url.replace(/index\.html$/, '');
  asset[1] = addCanonical(route, applyLayout(route, asset[1]));
  if (asset[1].includes('<!-- site:')) throw Error(url + ' has an unfilled layout marker');
}
const api=await readFile(join(root,'server/api.mjs'),'utf8');
const helpers=(await Promise.all(['storage','competition','payments','access','application-email','event-schedule'].map(name=>readFile(join(root,'server',name+'.mjs'),'utf8')))).join('\n');
const edition=JSON.parse(await readFile(join(root,'config/edition.json'),'utf8'));
for (const name of ['screening','coronation']) assets['/'+name+'.ics']=[types['.ics'],'',true];
const router=await readFile(join(root,'server/worker.mjs'),'utf8');
if(!api.includes('function handleApi('))throw Error('Missing application API handler');
await mkdir(join(root,'dist/server'),{recursive:true});
await mkdir(join(root,'dist/.openai'),{recursive:true});
await writeFile(join(root,'dist/server/index.js'),api+'\n'+helpers+'\nconst publishedEdition='+JSON.stringify(edition)+';\nconst pageAssets='+JSON.stringify(assets)+';\n'+router);
await cp(join(root,'.openai/hosting.json'),join(root,'dist/.openai/hosting.json'));
console.log('Built pageant Worker with '+Object.keys(assets).length+' public assets.');
