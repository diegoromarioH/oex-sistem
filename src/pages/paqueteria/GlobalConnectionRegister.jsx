import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, PackageSearch, Search } from "lucide-react";
import { asignarRecepcionGlobal, listarPendientesOexGlobal } from "../../services/globalConnectionService";

const norm = v => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g," ").trim();
const ref = r => r.detalle?.referencia_global || r.nombre_global || "";
const estado = r => String(r.detalle?.status_global || "").trim().toLowerCase();
const estados = {"on hand":"On Hand","in transit":"In Transit","in country":"In Country"};
const tipo = r => {
 const s=norm(r.detalle?.instrucciones_global || r.detalle?.logistica_global?.instrucciones);
 return /\b(AIR|AEREO)\b/.test(s)?"Aéreo":/\b(SEA|OCEAN|MARITIMO)\b/.test(s)?"Marítimo":"";
};
const peso = r => {
 const filas=r.detalle?.logistica_global?.filas;
 return Array.isArray(filas)&&filas.length&&filas.every(x=>Number.isFinite(x.peso_lb)&&x.peso_lb>0)?filas.reduce((n,x)=>n+x.peso_lb,0):null;
};
function sugerir(r,clientes){
 const n=norm(ref(r)), matches=n?clientes.filter(c=>norm(c.nombre)===n || (norm(c.codigo||c.codigo_cliente)&&norm(c.codigo||c.codigo_cliente)===n)):[];
 const c=matches.length===1?matches[0]:null;
 const ciudad=norm(c?.ciudad||c?.destino);
 return {clienteId:c?String(c.id):"",destino:ciudad==="MANAGUA"?"Managua":ciudad==="OMETEPE"?"Ometepe":"",tipoEnvio:tipo(r),sugerido:Boolean(c)};
}
export default function GlobalConnectionRegister({recepciones,clientes,auth,cargando,mostrarToast,onRegistered}){
 const pendientes=useMemo(()=>recepciones.filter(r=>r.estado==="sin_asignar"),[recepciones]);
 const [form,setForm]=useState({}),[seleccion,setSeleccion]=useState({}),[filtros,setFiltros]=useState(Object.keys(estados)),[buscar,setBuscar]=useState(""),[motivos,setMotivos]=useState(null),[error,setError]=useState(""),[ocupado,setOcupado]=useState(false),[resultado,setResultado]=useState([]);
 useEffect(()=>{
  let active=true;setMotivos(null);setError("");
  listarPendientesOexGlobal().then(data=>{if(active)setMotivos(Object.fromEntries(data.map(x=>[x.recepcion_id,x.motivo||""])))}).catch(e=>{if(active)setError(e.message||"No se pudo verificar OEX")});
  return()=>{active=false};
 },[recepciones]);
 const values=r=>({...sugerir(r,clientes),...form[r.id]});
 const motivo=r=>motivos===null?"Verificando OEX…":!Object.prototype.hasOwnProperty.call(motivos,r.id)?"Actualiza la lectura":motivos[r.id]||(!estados[estado(r)]?"Estado sin confirmar":"");
 const eligible=r=>!motivo(r);
 const valid=r=>{const f=values(r);return eligible(r)&&clientes.some(c=>String(c.id)===f.clienteId)&&["Managua","Ometepe"].includes(f.destino)&&["Aéreo","Marítimo"].includes(f.tipoEnvio)};
 const visibles=pendientes.filter(r=>(filtros.includes(estado(r))||(!estados[estado(r)]&&filtros.includes("sin_estado")))&&(!buscar||norm([r.tracking,r.almacen_id,ref(r)].join(" ")).includes(norm(buscar))));
 const elegibles=visibles.filter(eligible),selected=elegibles.filter(r=>seleccion[r.id]),listos=selected.filter(valid);
 const setField=(r,key,value)=>setForm(prev=>{const cliente=clientes.find(c=>String(c.id)===value);const ciudad=norm(cliente?.ciudad||cliente?.destino);return {...prev,[r.id]:{...prev[r.id],[key]:value,...(key==="clienteId"?{sugerido:false,destino:ciudad==="MANAGUA"?"Managua":ciudad==="OMETEPE"?"Ometepe":""}:{})}}});
 const toggleFilter=s=>{setFiltros(x=>x.includes(s)?x.filter(y=>y!==s):[...x,s]);setSeleccion({})};
 const registrar=async()=>{
  if(ocupado||!selected.length||listos.length!==selected.length)return;
  if(!window.confirm("Registrar "+selected.length+" paquete(s) en Envíos activos con los clientes y destinos seleccionados?"))return;
  setOcupado(true);setResultado([]);const res=[];
  try{
   for(const r of selected){
    const f=values(r);
    try{await asignarRecepcionGlobal({recepcion:r,cliente:clientes.find(c=>String(c.id)===f.clienteId),destino:f.destino,tipoEnvio:f.tipoEnvio,auth});res.push({id:r.id,tracking:r.tracking,ok:true});}
    catch(e){res.push({id:r.id,tracking:r.tracking,ok:false,error:e.message||"No se pudo registrar"});}
    setResultado([...res]);
   }
   setSeleccion(prev=>Object.fromEntries(Object.entries(prev).filter(([id])=>!res.some(x=>x.id===id&&x.ok))));
   const n=res.filter(x=>x.ok).length;
   mostrarToast?.(n+" registrados · "+(res.length-n)+" no registrados",n===res.length?"success":"error");
   await onRegistered?.();
  }finally{setOcupado(false)}
 };
 return <section className="gc-panel gc-register" aria-label="Registrar envíos activos">
  <div className="gc-panel-head"><div><h3>Registrar en Envíos activos</h3><p>Selecciona paquetes nuevos, confirma el cliente y el destino. Se comprueba el tracking y el almacén contra OEX y sus recibos históricos.</p></div><span className="gc-register-count">{pendientes.length} pendientes</span></div>
  <fieldset className="gc-register-filters" disabled={ocupado}><legend>Estado de Global Connection</legend>{Object.entries({...estados,sin_estado:"Sin confirmar"}).map(([key,label])=><label key={key}><input type="checkbox" checked={filtros.includes(key)} onChange={()=>toggleFilter(key)}/>{label} <b>{pendientes.filter(r=>key==="sin_estado"?!estados[estado(r)]:estado(r)===key).length}</b></label>)}</fieldset>
  <div className="gc-register-toolbar"><label><Search size={16}/><input aria-label="Buscar paquetes para registrar" placeholder="Buscar tracking, almacén o referencia" value={buscar} disabled={ocupado} onChange={e=>{setBuscar(e.target.value);setSeleccion({})}}/></label><label><input type="checkbox" checked={elegibles.length>0&&selected.length===elegibles.length} disabled={ocupado||!elegibles.length} onChange={e=>setSeleccion(e.target.checked?Object.fromEntries(elegibles.map(r=>[r.id,true])):{})}/>Seleccionar visibles ({elegibles.length})</label></div>
  {error&&<p role="alert" className="gc-warning">{error}. Actualiza el módulo antes de registrar.</p>}
  {cargando||motivos===null&&!error?<p role="status">Comprobando paquetes en OEX…</p>:!visibles.length?<div className="gc-empty"><PackageSearch size={26}/><b>No hay paquetes para estos filtros</b></div>:<div className="gc-list">{visibles.map(r=>{
   const f=values(r),block=motivo(r),w=peso(r);
   return <article className={"gc-card gc-register-card"+(seleccion[r.id]?" is-selected":"")} key={r.id}>
    <div className="gc-register-row"><label><input type="checkbox" aria-label={"Seleccionar registro "+r.almacen_id} checked={Boolean(seleccion[r.id])&&!block} disabled={ocupado||Boolean(block)} onChange={e=>setSeleccion(x=>({...x,[r.id]:e.target.checked}))}/><span><b>#{r.almacen_id}</b><small>{r.tracking}</small></span></label><span><b>{ref(r)||"Sin referencia"}</b><small>{estados[estado(r)]||"Sin confirmar"} · {w===null?"Peso sin confirmar":w.toFixed(2)+" lb"}</small></span><span className={block?"gc-warning":"gc-register-status"}>{block|| (valid(r)?"Listo":"Completar asignación")}</span></div>
    <div className="gc-register-fields"><label>Cliente<select aria-label={"Cliente almacén "+r.almacen_id} value={f.clienteId} disabled={ocupado||Boolean(block)} onChange={e=>setField(r,"clienteId",e.target.value)}><option value="">Seleccionar cliente…</option>{clientes.map(c=><option key={c.id} value={String(c.id)}>{c.nombre}{c.codigo?" · "+c.codigo:""}</option>)}</select>{f.sugerido&&<small>Coincidencia exacta sugerida; confirma el cliente.</small>}</label><label>Destino<select aria-label={"Destino almacén "+r.almacen_id} value={f.destino} disabled={ocupado||Boolean(block)} onChange={e=>setField(r,"destino",e.target.value)}><option value="">Seleccionar…</option><option>Managua</option><option>Ometepe</option></select></label><label>Tipo de envío<select aria-label={"Tipo almacén "+r.almacen_id} value={f.tipoEnvio} disabled={ocupado||Boolean(block)} onChange={e=>setField(r,"tipoEnvio",e.target.value)}><option value="">Seleccionar…</option><option>Aéreo</option><option>Marítimo</option></select></label></div>
   </article>
  })}</div>}
  <div className="gc-register-footer"><div><b>{selected.length} seleccionados · {listos.length} listos</b><p>{selected.length===listos.length?"Se registrarán con el estado actual de Global Connection.":"Completa cliente, destino y tipo de los seleccionados."}</p></div><button type="button" className="btn btn-primary" disabled={ocupado||cargando||!selected.length||listos.length!==selected.length} onClick={registrar}>{ocupado?"Registrando…":"Registrar en Envíos activos"}</button></div>
  {resultado.length>0&&<div role="status" className="gc-history"><h4>Resultado del registro</h4>{resultado.map(x=><div className="gc-detail" key={x.id}>{x.ok?<CheckCircle2 size={16}/>:<AlertTriangle size={16}/>}<code>{x.tracking}</code><span>{x.ok?"Registrado":x.error}</span></div>)}</div>}
 </section>;
}
