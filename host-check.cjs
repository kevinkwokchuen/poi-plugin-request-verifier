'use strict';
// Explicit identity checks for the reviewed installed host. Does not read
// profile files, inject code, access a guest frame, or modify host settings.
const path=require('node:path'),{createHash}=require('node:crypto');
const expectedHash='0b8f90e489f400a3659daeb639800cdfed85c93171c40fa7fce9edb364cb5d0a';
const homepage='https://play.games.dmm.com/game/kancolle';
const pluginName='poi-plugin-request-verifier';
function contextOk(win,proc,dirname){
 try{return win.isMain===true&&[false,undefined].includes(win.isSafeMode)&&win.POI_VERSION==='12.0.1'&&proc.type==='renderer'&&proc.platform==='win32'&&proc.arch==='x64'&&proc.versions.electron==='44.0.0'&&typeof win.PLUGIN_PATH==='string'&&path.isAbsolute(win.PLUGIN_PATH)&&path.resolve(dirname)===path.resolve(win.PLUGIN_PATH,'node_modules',pluginName);}catch{return false;}
}
function uniqueView(win,store){
 try{
  const v=store.getState()?.layout?.webview?.ref,rows=win.document.querySelectorAll('webview.kancolle-webview');
  return rows.length===1&&rows[0]===v&&v.isConnected===true?v:null;
 }catch{return null;}
}
function viewState(win,store,expected){
 const v=uniqueView(win,store);if(!v||v!==expected)return 'INVALID';
 try{
  const ready=v.isReady();let url;try{url=v.getURL()}catch{if(!ready)return 'WAITING';return 'INVALID';}
  if(url===homepage)return ready?'READY':'WAITING';
  return !ready&&!url?'WAITING':'INVALID';
 }catch{return 'INVALID';}
}
function selectView(win,store){const v=uniqueView(win,store);return v&&viewState(win,store,v)==='READY'?v:null;}
async function verifyArchive(rawFs,resourcesPath){
 try{
  if(typeof resourcesPath!=='string'||!path.isAbsolute(resourcesPath))return false;
  const archive=path.join(resourcesPath,'app.asar'),stat=await rawFs.promises.stat(archive);
  if(!stat.isFile()||stat.size!==121224523)return false;
  const hash=createHash('sha256');
  for await(const chunk of rawFs.createReadStream(archive))hash.update(chunk);
  return hash.digest('hex')===expectedHash;
 }catch{return false;}
}
module.exports=Object.freeze({contextOk,selectView,verifyArchive,viewState});
