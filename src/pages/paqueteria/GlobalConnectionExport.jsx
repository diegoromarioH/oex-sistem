import { useMemo, useState } from "react";
import { Download, PackageSearch } from "lucide-react";
import { COLUMNAS_GLOBAL, datosExportacionGlobal, erroresExportacionGlobal, descargarExcelGlobal } from "../../utils/globalConnectionExport";

const labels = {GuideNumber:"Guía",TrackingId:"Tracking",Carrier:"Transportista (opcional)",Description:"Descripción (opcional)",ShipmentTypeCode:"Tipo de envío",PackageTypeCode:"Embalaje",Bundles:"Bultos",VolumenCf:"Volumen (ft³)",WeightLb:"Peso (lb)",LengthIn:"Largo (in)",HeightIn:"Alto (in)",WidthIn:"Ancho (in)",Units:"Unidades",Amount:"Flete USD (0 = automático)"};

// Only use Global Connection's reported status, never infer it from OEX's local state.
function estadoProveedor(r) {
  const detalle=r.detalle||{};
  const normalizar=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
  const filas=detalle.logistica_global?.filas||[];
  const estados=filas.map(f=>normalizar(f.estado));
  if(estados.length>1&&new Set(estados).size>1)return {code:"mixed",label:"Estados mixtos"};
  const raw=detalle.status_global||filas[0]?.estado||"";
  const status=normalizar(raw);
  if(status==="on hand")return {code:"on_hand",label:"On Hand"};
  if(["in transit","en transito"].includes(status))return {code:"in_transit",label:"In Transit"};
  if(status==="in country")return {code:"in_country",label:"In Country"};
  return {code:status?"other":"unknown",label:raw||"Sin estado"};
}
const ESTADOS_GLOBAL = [
  {code:"on_hand",label:"On Hand"},
  {code:"in_transit",label:"In Transit"},
  {code:"in_country",label:"In Country"}
];
function coincideEstadoProveedor(r,filtro) {
  return filtro.includes(estadoProveedor(r).code);
}

export default function GlobalConnectionExport({recepciones, cargando, mostrarToast}) {
  const [seleccion,setSeleccion]=useState({});
  const [ediciones,setEdiciones]=useState({});
  const [buscar,setBuscar]=useState("");
  const [tipo,setTipo]=useState("");
  const [estado,setEstado]=useState("");
  const [estadoGlobal,setEstadoGlobal]=useState(()=>ESTADOS_GLOBAL.map(e=>e.code));
  const [desde,setDesde]=useState("");
  const [hasta,setHasta]=useState("");
  const [soloPendientes,setSoloPendientes]=useState(false);
  const [abierto,setAbierto]=useState(null);
  const [embalajeMasivo,setEmbalajeMasivo]=useState("");
  const rows=useMemo(()=>recepciones.map(r=>({r,data:{...datosExportacionGlobal(r),...ediciones[r.id]}})),[recepciones,ediciones]);
  const visible=rows.filter(({r,data})=>{
    const q=buscar.trim().toLowerCase(), date=(r.fecha_miami||"").slice(0,10);
    return (!q||[data.TrackingId,data.GuideNumber,r.nombre_global,r.cliente_nombre].some(v=>String(v||"").toLowerCase().includes(q)))
      &&(!tipo||String(data.ShipmentTypeCode)===tipo)&&(!estado||r.estado===estado)&&coincideEstadoProveedor(r,estadoGlobal)
      &&(!desde||(date&&date>=desde))&&(!hasta||(date&&date<=hasta))
      &&(!soloPendientes||erroresExportacionGlobal(data).some(e=>!e.startsWith("Confirmar")));
  });
  const selected=rows.filter(({r})=>seleccion[r.id]&&coincideEstadoProveedor(r,estadoGlobal));
  const sinEstado=rows.filter(({r})=>estadoProveedor(r).code==="unknown").length;
  const conteoEstados=Object.fromEntries(ESTADOS_GLOBAL.map(e=>[e.code,rows.filter(({r})=>estadoProveedor(r).code===e.code).length]));
  const cambioEstadoGlobal=(code,checked)=>{
    const next=checked?[...new Set([...estadoGlobal,code])]:estadoGlobal.filter(e=>e!==code);
    setEstadoGlobal(next);
    setSeleccion(old=>Object.fromEntries(rows.filter(({r})=>old[r.id]&&coincideEstadoProveedor(r,next)).map(({r})=>[r.id,true])));
  };
  const incomplete=selected.filter(({data})=>erroresExportacionGlobal(data).length);
  const allVisible=visible.length>0&&visible.every(({r})=>seleccion[r.id]);
  const field=(id,key,value)=>setEdiciones(old=>({...old,[id]:{...old[id],[key]:value,...(key==="GuideNumber"?{confirmarGuia:false}:["LengthIn","HeightIn","WidthIn"].includes(key)?{confirmarMedidas:false}:{})}}));
  const toggleVisible=()=>setSeleccion(old=>({...old,...Object.fromEntries(visible.map(({r})=>[r.id,!allVisible]))}));
  const confirmarSeleccion=()=>setEdiciones(old=>({...old,...Object.fromEntries(selected.map(({r})=>[r.id,{...old[r.id],confirmarGuia:true,confirmarMedidas:true}]))}));
  const aplicarEmbalaje=()=>{if(!embalajeMasivo)return;setEdiciones(old=>({...old,...Object.fromEntries(selected.filter(({data})=>!data.PackageTypeCode).map(({r})=>[r.id,{...old[r.id],PackageTypeCode:embalajeMasivo}]))}));};
  const exportar=()=>{
    try{descargarExcelGlobal(selected.map(({data})=>data));mostrarToast?.("Excel generado con "+selected.length+" paquetes.","success");}
    catch(e){mostrarToast?.(e.message,"error");}
  };
  return <section className="gc-panel gc-export">
    <div className="gc-panel-head"><div><h3>Exportar carga masiva</h3><p>Selecciona recepciones y descarga las dos hojas de la plantilla original de Excel.</p></div></div>
    <div className="gc-export-filters">
      <label>Buscar<input value={buscar} onChange={e=>setBuscar(e.target.value)} placeholder="Tracking, almacén o referencia"/></label>
      <label>Tipo<select value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Todos</option><option value="2">Aéreo</option><option value="1">Marítimo</option></select></label>
      <label>Asignación<select value={estado} onChange={e=>setEstado(e.target.value)}><option value="">Todas</option><option value="sin_asignar">Sin asignar</option><option value="coincidencia">Coincidencia</option><option value="asignado">Asignado</option><option value="ignorado">Ignorado</option></select></label>
      <label>Recibido desde<input type="date" value={desde} onChange={e=>setDesde(e.target.value)}/></label>
      <label>Hasta<input type="date" value={hasta} onChange={e=>setHasta(e.target.value)}/></label>
    </div>
    <div className="gc-export-actions" role="group" aria-label="Estado Global">
      <strong>Estado Global</strong>
      {ESTADOS_GLOBAL.map(e=><label className="gc-export-check" key={e.code}><input type="checkbox" checked={estadoGlobal.includes(e.code)} onChange={ev=>cambioEstadoGlobal(e.code,ev.target.checked)}/>{e.label} ({conteoEstados[e.code]})</label>)}
    </div>
    {sinEstado>0&&<p className="gc-warning">{sinEstado} paquete(s) sin estado de Global Connection. Actualiza la lectura con el marcador para poder filtrarlos por estado.</p>}
    <div className="gc-export-actions">
      <label className="gc-export-check"><input type="checkbox" checked={allVisible} disabled={!visible.length} onChange={toggleVisible}/> Seleccionar visibles ({visible.length})</label>
      <label className="gc-export-check"><input type="checkbox" checked={soloPendientes} onChange={e=>setSoloPendientes(e.target.checked)}/> Solo datos faltantes</label>
      <button type="button" className="btn btn-ghost" disabled={!selected.length} onClick={()=>setSeleccion({})}>Limpiar selección</button>
      <span>{selected.length} seleccionados · {incomplete.length} por revisar</span>
    </div>
    <div className="gc-export-note">
      <p>Guía propuesta: ID de almacén. Las medidas se leen como largo × ancho × alto, pendiente de confirmación. Cuando hay varios renglones de bultos, revisa las medidas y el embalaje antes de descargar.</p>
      <button type="button" className="btn btn-secondary" disabled={!selected.length} onClick={confirmarSeleccion}>Confirmar guía y dimensiones de seleccionados</button>
    </div>
    <div className="gc-export-actions"><label>Embalaje faltante en los seleccionados <select value={embalajeMasivo} onChange={e=>setEmbalajeMasivo(e.target.value)}><option value="">Seleccionar…</option><option value="1">Caja</option><option value="2">Bolsa</option></select></label><button type="button" className="btn btn-secondary" disabled={!embalajeMasivo||!selected.some(({data})=>!data.PackageTypeCode)} onClick={aplicarEmbalaje}>Completar embalaje faltante</button></div>
    {cargando?<p>Cargando paquetes…</p>:!visible.length?<div className="gc-empty"><PackageSearch/><b>No hay paquetes para estos filtros</b></div>:
    <div className="gc-export-table" role="region" aria-label="Paquetes para exportar" tabIndex={0}>
      <table><thead><tr><th>Sel.</th><th>Almacén / Tracking</th><th>Referencia</th><th>Recepción</th><th>Estado Global</th><th>Tipo</th><th>Peso</th><th>Medidas L × A × H</th><th>Revisión</th></tr></thead><tbody>
      {visible.map(({r,data})=>{
        const errors=erroresExportacionGlobal(data);
        return <tr key={r.id}><td><input type="checkbox" aria-label={"Seleccionar almacén "+r.almacen_id} checked={!!seleccion[r.id]} onChange={e=>setSeleccion(old=>({...old,[r.id]:e.target.checked}))}/></td>
          <td><b>#{r.almacen_id}</b><small>{r.tracking}</small></td><td>{r.detalle?.referencia_global||r.nombre_global||"—"}</td><td>{r.fecha_miami?.slice(0,10)||"—"}</td>
          <td>{estadoProveedor(r).label}</td><td>{Number(data.ShipmentTypeCode)===2?"Aéreo":Number(data.ShipmentTypeCode)===1?"Marítimo":"—"}</td><td>{data.WeightLb!==""?data.WeightLb+" lb":"—"}</td>
          <td>{[data.LengthIn,data.WidthIn,data.HeightIn].every(x=>x!=="")?[data.LengthIn,data.WidthIn,data.HeightIn].join(" × "):"—"}</td>
          <td><span className={errors.length?"gc-warning":"gc-export-ready"}>{errors.length?errors.length+" por revisar":"Listo"}</span><button type="button" className="btn btn-ghost" onClick={()=>setAbierto(r.id)}>Revisar</button></td>
        </tr>;
      })}
      </tbody></table>
    </div>}
    {abierto&&(()=>{const row=rows.find(({r})=>r.id===abierto);if(!row)return null;const {r,data}=row;return <div className="gc-export-editor" role="region" aria-label="Editar datos de exportación">
      <div className="gc-panel-head"><div><h3>Revisar almacén #{r.almacen_id}</h3><p>Cambios para este Excel; no modifican los datos del envío en OEX.</p></div><button type="button" className="btn btn-ghost" onClick={()=>setAbierto(null)}>Cerrar</button></div>
      {r.detalle?.logistica_global?.filas?.length>0&&<p>Medidas originales: {r.detalle.logistica_global.filas.map(f=>f.medidas||"Sin medidas").join(" / ")}</p>}
      <div className="gc-export-fields">{COLUMNAS_GLOBAL.map(key=><label key={key}>{labels[key]}
        {key==="ShipmentTypeCode"||key==="PackageTypeCode"?<select value={data[key]??""} onChange={e=>field(r.id,key,e.target.value)}><option value="">Seleccionar…</option><option value="1">{key==="ShipmentTypeCode"?"Marítimo":"Caja"}</option><option value="2">{key==="ShipmentTypeCode"?"Aéreo":"Bolsa"}</option></select>:
          <input type={COLUMNAS_GLOBAL.indexOf(key)>=4?"number":"text"} min={0} step="any" value={data[key]??""} onChange={e=>field(r.id,key,e.target.value)}/>}
      </label>)}</div>
      <div className="gc-export-actions"><label className="gc-export-check"><input type="checkbox" checked={!!data.confirmarGuia} onChange={e=>field(r.id,"confirmarGuia",e.target.checked)}/> Guía verificada</label><label className="gc-export-check"><input type="checkbox" checked={!!data.confirmarMedidas} onChange={e=>field(r.id,"confirmarMedidas",e.target.checked)}/> Dimensiones verificadas</label><button type="button" className="btn btn-primary" onClick={()=>setAbierto(null)}>Terminar revisión</button></div>
      {erroresExportacionGlobal(data).length>0&&<p className="gc-warning">Pendiente: {erroresExportacionGlobal(data).map(k=>labels[k]||k).join(", ")}</p>}
    </div>;})()}
    <div className="gc-export-footer">
      <span>{selected.length} paquetes seleccionados {incomplete.length?("· "+incomplete.length+" requieren revisión"):""}</span>
      <button type="button" className="btn btn-primary" disabled={!selected.length||incomplete.length>0} onClick={exportar}><Download size={17}/> Descargar Excel</button>
    </div>
  </section>;
}
