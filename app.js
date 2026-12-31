import {TIME_PATTERNS, GATE_PATTERNS} from './engine.mjs';
import {demo} from './demo.mjs';

const $ = id => document.getElementById(id);
const audio = new AudioContext();
const sampleRate = audio.sampleRate;
const worker = new Worker('./worker.js', {type:'module'});
const options = {time:'halftime', gate:'off'};
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
let original, processed, fileName, wav, timer, id = 0, loadId = 0;
let busy=false, pending=false;
let frame, player, start = 0, comparing = false, resume = false, taps = [];
const message = text => $('status').textContent = text;
$('rate').textContent = 'Browser audio rate · ' + sampleRate/1000 + ' kHz';

function pads(bank, patterns, labels) {
  Object.entries(patterns).forEach(([key, pattern], index) => {
    const button = document.createElement('button');
    const path = bank === 'time'
      ? pattern.map(([a,b,c,d]) => 'M'+(2+a*74)+' '+(25-c*22)+'L'+(2+b*74)+' '+(25-d*22)).join('')
      : pattern?.map((v,i) => 'M'+(2+i*4.9)+' 24v-'+(2+v*19)).join('') || 'M2 14H76';
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 78 28"><path d="'+path+'"/></svg>'+labels[index];
    button.setAttribute('aria-pressed', key===options[bank]);
    button.onclick = () => {
      for (const pad of $(bank).children) pad.setAttribute('aria-pressed', pad===button);
      options[bank]=key;
      schedule();
    };
    $(bank).append(button);
  });
}
pads('time',TIME_PATTERNS,['Off','Halftime','Halftime x2','1/8 stutter','End stutter','Reverse','End reverse','Tape stop']);
pads('gate',GATE_PATTERNS,['Off','1/8','Trance','Pump']);

function buffer(channels) {
  const b = audio.createBuffer(channels.length, channels[0].length, sampleRate);
  channels.forEach((c,i)=>b.copyToChannel(c,i));
  return b;
}
function stamp(seconds) {
  return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
}
function head() {
  if (!original) return;
  const t = player || resume ? (audio.currentTime-start)%original.duration : 0;
  $('cursor').style.left = 100*t/original.duration+'%';
  $('clock').textContent = stamp(t)+' / '+stamp(original.duration);
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function tick() {
  cancelAnimationFrame(frame);
  if (!player) return;
  if(!reduced.matches || $('clock').textContent.split(' ')[0]!==stamp((audio.currentTime-start)%original.duration)) head();
  frame=requestAnimationFrame(tick);
}
function halt() {
  cancelAnimationFrame(frame);
  player?.stop();
  player = null;
  resume = false;
  $('play').textContent='▶ Play';
  head();
}
function sound(restart=false) {
  if (!(comparing ? original : processed)) return;
  const now = audio.currentTime;
  if (restart) start=now;
  const next = audio.createBufferSource();
  next.buffer = comparing ? original : processed;
  next.loop=true;
  next.connect(audio.destination);
  next.start(now,(now-start)%original.duration);
  player?.stop(now);
  player=next;
  resume=false;
  $('play').textContent='■ Stop';
}
$('play').onclick=()=>{
  if (player || resume) return halt();
  audio.resume();
  sound(true);
  tick();
};
function compare(before) {
  comparing=before;
  $('play').disabled=!player && !resume && !(before ? original : processed);
  $('before').setAttribute('aria-pressed',before);
  $('after').setAttribute('aria-pressed',!before);
  if (player && (before || processed)) sound();
  else if (player) {player.stop(); player=null; resume=true;}
  else if (resume && before) {sound(); tick();}
}
$('before').onclick=()=>compare(true);
$('after').onclick=()=>compare(false);

const peaks=new WeakMap();
function waveform(b,width) {
  if(peaks.get(b)?.length===width*2) return peaks.get(b);
  const points=new Float32Array(width*2);
  const step=b.length/width;
  for(let i=0;i<b.numberOfChannels;i++){
    const c=b.getChannelData(i);
    for(let x=0;x<width;x++) {
      let lo=points[x*2],hi=points[x*2+1];
      const end=Math.min(c.length,Math.ceil((x+1)*step));
      for(let j=Math.floor(x*step);j<end;j++){
        lo=Math.min(lo,c[j]);hi=Math.max(hi,c[j]);
      }
      points[x*2]=lo;points[x*2+1]=hi;
    }
  }
  peaks.set(b,points);
  return points;
}
function draw() {
  if (!original) return;
  const width=canvas.clientWidth, height=canvas.clientHeight, d=devicePixelRatio;
  canvas.width=width*d;
  canvas.height=height*d;
  ctx.scale(d,d);
  ctx.font='bold 10px monospace';
  const bar=240/(options.bpm||120)*width/original.duration;
  const left=(options.offsetSec||0)*width/original.duration;
  for (let x=left%bar; x<width; x+=bar) {
    ctx.fillStyle='#33373c';
    ctx.fillRect(x,0,1,height);
    if (bar>42 && x>=left-0.1) {
      ctx.fillStyle='#9ea5ad';
      ctx.fillText(String(1+Math.round((x-left)/bar)).padStart(2,'0'),x+5,13);
    }
    if (bar>60) for(let i=1;i<4;i++) {
      ctx.fillStyle='#1a1e22';
      ctx.fillRect(x+i*bar/4,0,1,height);
    }
  }
  [original,processed].forEach((b,i)=>{
    if (!b) return;
    const y=height*(.25+i*.5)+6;
    const points=waveform(b,width);
    ctx.fillStyle=i?'#ff894f':'#a9bfce';
    for(let x=0;x<width;x++){
      const lo=points[x*2],hi=points[x*2+1];
      ctx.fillRect(x,y-hi*height*.24,1,1+(hi-lo)*height*.24);
    }
    ctx.fillStyle='#090b0dee';
    ctx.fillRect(4,y-9,50,18);
    ctx.fillStyle=i?'#ff995b':'#c0d4e2';
    ctx.fillText(i?'AFTER':'BEFORE',10,y+4);
  });
}
new ResizeObserver(draw).observe(canvas);

function invalidate() {
  id++;
  pending=false;
  clearTimeout(timer);
  $('save').removeAttribute('aria-busy');
  processed=wav=null;
  $('save').disabled=true;
  $('thanks').hidden=true;
  message('');
  if (player && !comparing) {player.stop();player=null;resume=true;}
  $('play').disabled=!player && !resume && !(comparing && original);
  draw();
}
function failure(text) {
  halt();
  $('play').disabled=!(comparing && original);
  message(text);
}
function schedule(delay=150) {
  if(!original) return;
  invalidate();
  const bpm=+$('bpm').value, offsetSec=$('offset').valueAsNumber/1000;
  if(!(bpm>=40 && bpm<=300)) return failure('Enter a tempo from 40 to 300 BPM.');
  if(!(offsetSec>=0 && offsetSec<original.duration)) return failure('Set the first beat inside the loop, or enter 0.');
  Object.assign(options,{bpm,offsetSec,mix:$('mix').value/100});
  message('');
  $('save').setAttribute('aria-busy','true');
  timer=setTimeout(dispatch,delay);
}
function dispatch() {
    if(busy) {pending=true;return;}
    busy=true;
    const channels=Array.from({length:original.numberOfChannels},(_,i)=>original.getChannelData(i).slice());
    worker.postMessage({id,channels,sampleRate,options},channels.map(c=>c.buffer));

}
const renderError=()=>failure('Could not render this effect. Try a shorter clip or reload the page.');
worker.onerror=renderError;
worker.onmessage=({data})=>{
  busy=false;
  if(pending) {pending=false;dispatch();return;}
  if(data.id!==id) return;
  $('save').removeAttribute('aria-busy');
  if(data.error) return renderError();
  try {
    processed=buffer(data.out);
    wav=data.wav;
    draw();
    $('save').disabled=$('play').disabled=false;
    if(resume) {sound();tick();}
  } catch {renderError();}
};
for(const key of ['bpm','mix','offset']) $(key).oninput=()=>{
  $('amount').textContent=$('mix').value+'%';
  schedule();
};
$('tap').onclick=()=>{
  const t=performance.now();
  if(t-taps.at(-1)>1550) taps=[];
  taps.push(t);
  taps=taps.slice(-6);
  if(taps.length<2) return message('Tap again on the next beat.');
  $('bpm').value=Math.max(40,Math.min(300,Math.round(60000*(taps.length-1)/(t-taps[0]))));
  schedule();
};
$('save').onclick=()=>{
  if(!wav) return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));
  const pattern=options.time+(options.gate==='off'?'':'-'+options.gate);
  a.download=fileName+'-'+pattern+'-'+options.bpm+'bpm.wav';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  $('thanks').hidden=false;
  message('WAV prepared.');
};
for(const link of $('thanks').children) link.href=$(link.hash.slice(1)).href;
const groove=buffer(demo(sampleRate));
async function load(file) {
  const request=++loadId;
  $('clock').textContent='0:00 / 0:00';
  $('cursor').style.left='0';
  halt();
  original=null;
  invalidate();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  $('name').textContent=file?.name || 'Night Drive · Demo loop';
  message('');
  taps=[];
  if(file?.size>60000000) return failure('File exceeds 60 MB. Choose a smaller file.');
  try {
    const b=file ? await audio.decodeAudioData(await file.arrayBuffer()) : groove;
    if(request!==loadId) return;
    if(b.duration>360) return failure('Longer than 6 minutes. Trim the audio and try again.');
    const channels=Array.from({length:Math.min(2,b.numberOfChannels)},(_,i)=>b.getChannelData(i));
    if(!channels.some(c=>c.some(v=>Math.abs(v)>1e-7))) return failure('This file is silent. Choose audio with sound in the first two channels.');
    original=b.numberOfChannels<=2 ? b : buffer(channels);
    fileName=file ? file.name.replace(/\.[^.]+$/,'') : 'night-drive';
    const hint=Number(fileName.match(/(?:^|\D)(\d{2,3}(?:\.\d+)?)\s*bpm/i)?.[1]);
    if(!file) $('bpm').value=120;
    else if(hint>=40 && hint<=300) $('bpm').value=hint;
    $('offset').value=0;
    compare(false);
    head();
    schedule(0);
  } catch {
    if(request===loadId) failure('Unsupported audio. Try a WAV or MP3 file.');
  }
}
$('demo').onclick=()=>load();
$('pick').onclick=()=>$('file').click();
$('file').onchange=e=>{
  if(e.target.files.length) load(e.target.files[0]);
  e.target.value='';
};
window.ondragover=e=>e.preventDefault();
window.ondrop=e=>{
  e.preventDefault();
  if(e.dataTransfer.files.length) load(e.dataTransfer.files[0]);
};
load();
