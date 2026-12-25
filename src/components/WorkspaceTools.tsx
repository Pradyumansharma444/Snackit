import {useEffect,useRef,useState} from 'react';
import {RefreshCw,Settings2,Check,Timer} from 'lucide-react';
import {Appearance} from './Appearance';
import {Sheet} from './Shell';
import './studio.css';

const times=[['Off',0],['30 sec',30],['1 min',60],['2 min',120],['5 min',300],['15 min',900]] as const;
export function WorkspaceTools({scope,busy,refresh}:{scope:string;busy:boolean;refresh:()=>Promise<boolean|undefined>}){
 const key='snackit.refresh.'+scope;
 const [seconds,set]=useState(()=>times.find(t=>t[1]===Number(localStorage.getItem(key)))?.[1]??0);
 const [open,show]=useState(false);
 const [status,display]=useState(''),[last,stamp]=useState('');
 const running=useRef(false);
 async function run(auto=false){
 if(busy||running.current)return;
 if(auto&&(document.hidden||!navigator.onLine||document.querySelector('dialog[open],.vd-main form,.vd-main .form,.vd-main input[type="file"]:focus')))return;
 running.current=true;display('Refreshing…');
 try{
 const [ok]=await Promise.all([refresh(),new Promise(resolve=>setTimeout(resolve,650))]);
 if(ok){stamp(new Date().toLocaleTimeString('en-IN'));display('Updated')}else display('Refresh failed');
 }finally{running.current=false}
 }
 const latest=useRef(run);latest.current=run;
 useEffect(()=>{if(!seconds)return;const id=setInterval(()=>void latest.current(true),seconds*1000);return()=>clearInterval(id)},[seconds]);
 useEffect(()=>{if(!status||status==='Refreshing…')return;const id=setTimeout(()=>display(''),1800);return()=>clearTimeout(id)},[status]);
 return <>
 <button className="round studio-settings" aria-label="Dashboard settings" title="Auto-refresh and appearance" onClick={()=>show(true)}><Settings2 size={18}/>{seconds>0&&<i/>}</button>
 <button className="round sync" aria-label="Refresh dashboard" aria-busy={status==='Refreshing…'} title={last?'Last updated '+last:'Refresh dashboard'} disabled={busy||status==='Refreshing…'} onClick={()=>void run()}><RefreshCw size={17}/></button>
 {status&&<aside className="refresh-feedback" role="status">{status==='Refreshing…'?<img src="/mark.svg" alt=""/>:status==='Updated'?<Check size={18}/>:null}{status}</aside>}
 {open&&<Sheet title="Dashboard settings" close={()=>show(false)}>
 <div className="studio-preferences"><h3><Timer size={20}/>Auto-refresh</h3>
 <div className="timer-options">{times.map(([name,t])=><button key={t} aria-pressed={seconds===t} onClick={()=>{set(t);localStorage.setItem(key,String(t))}}>{name}</button>)}</div>
 <p>Saved on this device. Pauses when this tab is hidden or an editor is open.{last&&' Last updated '+last+'.'}</p>
 <Appearance/>
 <button className="solid" onClick={()=>show(false)}>Done</button></div></Sheet>}
 </>
}
