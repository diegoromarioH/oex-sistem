import { useEffect, useMemo, useRef, useState } from "react";
import { Download, PackageSearch, Search, AlertTriangle, CheckCircle2, RefreshCw, X } from "lucide-react";
import { COLUMNAS_GLOBAL, datosExportacionGlobal, erroresExportacionGlobal, descargarExcelGlobal } from "../../utils/globalConnectionExport";

import { listarVerificacionesDarioGlobal, verificarDarioGlobal } from "../../services/globalConnectionService";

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

const normDario=v=>String(v??"").trim().toUpperCase();
const DARIO_LABELS={registrado:"Registrado",no_encontrado:"No encontrado",sin_verificar:"Sin verificar"};
function estadoDario(row,verificaciones){
  const v=verificaciones[row.r.id];
  return v&&normDario(v.almacen_id)===normDario(row.data.GuideNumber)&&normDario(v.tracking)===normDario(row.data.TrackingId)?v:{estado:"sin_verificar"};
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
  const [filtroDario,setFiltroDario]=useState("");
  const [verificaciones,setVerificaciones]=useState({});
  const [cargandoDario,setCargandoDario]=useState(true);
  const [verificandoDario,setVerificandoDario]=useState(false);
  const [errorDario,setErrorDario]=useState("");
  const [abierto,setAbierto]=useState(null);
  const [embalajeMasivo,setEmbalajeMasivo]=useState("");
  const dialogRef=useRef(null);
  const masterRef=useRef(null);
  const rows=useMemo(()=>recepciones.map(r=>({r,data:{...datosExportacionGlobal(r,ediciones[r.id]?.ShipmentTypeCode),...ediciones[r.id]}})),[recepciones,ediciones]);
  const coincideDario=(row,filtro=filtroDario)=>!filtro||estadoDario(row,verificaciones).estado===filtro;
  const visible=rows.filter(({r,data})=>{
    const q=buscar.trim().toLowerCase(), date=(r.fecha_miami||"").slice(0,10);
    return (!q||[data.TrackingId,data.GuideNumber,r.nombre_global,r.cliente_nombre].some(v=>String(v||"").toLowerCase().includes(q)))
      &&(!tipo||String(data.ShipmentTypeCode)===tipo)&&(!estado||r.estado===estado)&&coincideEstadoProveedor(r,estadoGlobal)
      &&(!desde||(date&&date>=desde))&&(!hasta||(date&&date<=hasta))
      &&(!soloPendientes||erroresExportacionGlobal(data).length>0)&&coincideDario({r,data});
  });
  const selected=rows.filter(row=>seleccion[row.r.id]&&coincideEstadoProveedor(row.r,estadoGlobal)&&coincideDario(row));
  const registradosSeleccionados=selected.filter(row=>estadoDario(row,verificaciones).estado==="registrado").length;
  const sinVerificarSeleccionados=selected.filter(row=>estadoDario(row,verificaciones).estado==="sin_verificar").length;
  const conteoDario=Object.fromEntries(Object.keys(DARIO_LABELS).map(key=>[key,rows.filter(row=>coincideEstadoProveedor(row.r,estadoGlobal)&&estadoDario(row,verificaciones).estado===key).length]));
  const cargarVerificaciones=async()=>{const data=await listarVerificacionesDarioGlobal();setVerificaciones(Object.fromEntries(data.map(v=>[v.recepcion_id,v])));};
  useEffect(()=>{let active=true;listarVerificacionesDarioGlobal().then(data=>{if(active)setVerificaciones(Object.fromEntries(data.map(v=>[v.recepcion_id,v])));}).catch(e=>{if(active)setErrorDario(e.message);}).finally(()=>{if(active)setCargandoDario(false);});return()=>{active=false;};},[]);
  const actualizarDario=async()=>{setVerificandoDario(true);setErrorDario("");try{await verificarDarioGlobal();setSeleccion({});await cargarVerificaciones();mostrarToast?.("Verificación de Darío actualizada.","success");}catch(e){setErrorDario(e.message);mostrarToast?.(e.message,"error");}finally{setVerificandoDario(false);}};
  const cambiarFiltroDario=value=>{setFiltroDario(value);setSeleccion({});};
  const sinEstado=rows.filter(({r})=>estadoProveedor(r).code==="unknown").length;
  const conteoEstados=Object.fromEntries(ESTADOS_GLOBAL.map(e=>[e.code,rows.filter(({r})=>estadoProveedor(r).code===e.code).length]));
  const cambioEstadoGlobal=(code,checked)=>{
    const next=checked?[...new Set([...estadoGlobal,code])]:estadoGlobal.filter(e=>e!==code);
    setEstadoGlobal(next);
    setSeleccion(old=>Object.fromEntries(rows.filter(({r})=>old[r.id]&&coincideEstadoProveedor(r,next)).map(({r})=>[r.id,true])));
  };
  const incomplete=selected.filter(({data})=>erroresExportacionGlobal(data).length);
  const allVisible=visible.length>0&&visible.every(({r})=>seleccion[r.id]);
  const visibleIds=new Set(visible.map(({r})=>r.id));
  const hiddenSelected=selected.filter(({r})=>!visibleIds.has(r.id)).length;
  const someVisible=visible.some(({r})=>seleccion[r.id]);
  const editRow=rows.find(({r})=>r.id===abierto);
  const editErrors=editRow?erroresExportacionGlobal(editRow.data):[];
  const hayFiltros=Boolean(buscar||tipo||estado||desde||hasta||soloPendientes||filtroDario);
  useEffect(()=>{if(masterRef.current)masterRef.current.indeterminate=someVisible&&!allVisible;},[someVisible,allVisible]);
  useEffect(()=>{
    const dialog=dialogRef.current;
    if(abierto&&editRow&&dialog&&!dialog.open)dialog.showModal();
  },[abierto,Boolean(editRow)]);
  const limpiarFiltros=()=>{setBuscar("");setTipo("");setEstado("");setDesde("");setHasta("");setSoloPendientes(false);setFiltroDario("");setSeleccion({});};
  const cerrarEditor=()=>setAbierto(null);
  const field=(id,key,value)=>setEdiciones(old=>({...old,[id]:{...old[id],[key]:value}}));
  const toggleVisible=()=>setSeleccion(old=>({...old,...Object.fromEntries(visible.map(({r})=>[r.id,!allVisible]))}));
  const aplicarEmbalaje=()=>{if(!embalajeMasivo)return;setEdiciones(old=>({...old,...Object.fromEntries(selected.map(({r})=>[r.id,{...old[r.id],PackageTypeCode:embalajeMasivo}]))}));};
  const exportar=()=>{
    if(registradosSeleccionados&&!window.confirm(registradosSeleccionados+" paquetes seleccionados ya existen en Darío. ¿Descargar de todas formas?"))return;
    if(sinVerificarSeleccionados&&!window.confirm(sinVerificarSeleccionados+" paquetes aún no fueron verificados en Darío y podrían duplicarse. ¿Descargar de todas formas?"))return;
    try{descargarExcelGlobal(selected.map(({data})=>data));mostrarToast?.("Excel generado con "+selected.length+" paquetes.","success");}
    catch(e){mostrarToast?.(e.message,"error");}
  };
  return <section className="gc-panel gc-export" aria-labelledby="gc-export-title">
    <header className="gc-export-header">
      <div className="gc-export-heading"><div className="gc-export-symbol"><Download size={22}/></div><div><h3 id="gc-export-title">Exportar carga masiva</h3><p>Organiza los paquetes y descarga la plantilla original de Excel.</p></div></div>
      <span className="gc-export-file">XLSX <span>·</span> 14 columnas</span>
    </header>

    <div className="gc-export-filterarea">
      <div className="gc-export-section-label"><strong>Estado de Global Connection</strong><span>Selecciona uno o varios</span></div>
      <div className="gc-status-grid" role="group" aria-label="Estado Global">
        {ESTADOS_GLOBAL.map(e=><label key={e.code} className={"gc-status-option gc-status-"+e.code+(estadoGlobal.includes(e.code)?" is-selected":"")}>
          <input type="checkbox" checked={estadoGlobal.includes(e.code)} onChange={ev=>cambioEstadoGlobal(e.code,ev.target.checked)}/>
          <span className="gc-status-caption"><i aria-hidden="true"/>{e.label}</span><strong>{conteoEstados[e.code]}</strong>
        </label>)}
      </div>
      <div className="gc-export-filters">
        <label className="gc-export-search">Buscar<span className="gc-search-input"><Search size={17}/><input value={buscar} onChange={e=>setBuscar(e.target.value)} placeholder="Tracking, almacén o referencia"/></span></label>
        <label>Tipo de envío<select value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Todos</option><option value="2">Aéreo</option><option value="1">Marítimo</option></select></label>
        <label>Asignación<select value={estado} onChange={e=>setEstado(e.target.value)}><option value="">Todas</option><option value="sin_asignar">Sin asignar</option><option value="coincidencia">Coincidencia</option><option value="asignado">Asignado</option><option value="ignorado">Ignorado</option></select></label>
        <label>Recibido desde<input type="date" value={desde} onChange={e=>setDesde(e.target.value)}/></label>
        <label>Hasta<input type="date" value={hasta} onChange={e=>setHasta(e.target.value)}/></label>
      </div>
      <div className="gc-export-bulk-item gc-dario-filter">
        <label htmlFor="gc-dario-registration">Registro en Darío Import</label>
        <div className="gc-bulk-input"><select id="gc-dario-registration" value={filtroDario} onChange={e=>cambiarFiltroDario(e.target.value)} disabled={cargandoDario||verificandoDario}><option value="">Todos los registros</option><option value="no_encontrado">No registrados en Darío ({conteoDario.no_encontrado})</option><option value="registrado">Ya registrados ({conteoDario.registrado})</option><option value="sin_verificar">Sin verificar ({conteoDario.sin_verificar})</option></select><button type="button" className="btn btn-secondary" disabled={verificandoDario||cargandoDario} onClick={actualizarDario}><RefreshCw size={15}/> {verificandoDario?"Verificando…":"Verificar en Darío"}</button></div>
        <p>El filtro usa la última verificación disponible. Actualiza antes de exportar y después de cargar paquetes en Darío.</p>
        {errorDario&&<p role="alert">{errorDario}</p>}
      </div>
      <div className="gc-export-filterbottom">
        <label className="gc-export-check"><input type="checkbox" checked={soloPendientes} onChange={e=>setSoloPendientes(e.target.checked)}/> Solo datos faltantes</label>
        {hayFiltros&&<button type="button" className="btn btn-ghost" onClick={limpiarFiltros}><X size={15}/> Limpiar filtros</button>}
      </div>
    </div>

    {sinEstado>0&&<div className="gc-export-alert" role="status"><AlertTriangle size={19}/><div><strong>{sinEstado} paquetes sin estado confirmado</strong><p>Actualiza la lectura con el marcador de Global Connection para incluirlos en los filtros.</p></div></div>}

    <div className="gc-export-toolbar">
      <label className="gc-export-check"><input ref={masterRef} type="checkbox" checked={allVisible} disabled={!visible.length} onChange={toggleVisible}/> Seleccionar visibles <strong>({visible.length})</strong></label>
      <div className="gc-export-toolbar-right">
        <span className="gc-selection-count" aria-live="polite">{selected.length} seleccionados</span>
        {selected.length>0&&<button type="button" className="btn btn-ghost" onClick={()=>setSeleccion({})}>Limpiar selección</button>}
      </div>
    </div>
    {hiddenSelected>0&&<div className="gc-export-hidden"><span>{hiddenSelected} seleccionados fuera de los filtros actuales.</span><button type="button" className="btn btn-ghost" onClick={()=>setSeleccion(old=>Object.fromEntries(Object.entries(old).filter(([id])=>visibleIds.has(id))))}>Quitar ocultos</button></div>}

    {cargando?<div className="gc-export-empty" role="status"><PackageSearch size={30}/><strong>Cargando paquetes…</strong></div>:!visible.length?<div className="gc-export-empty"><PackageSearch size={30}/><strong>{estadoGlobal.length?"No hay paquetes para estos filtros":"Selecciona al menos un estado"}</strong><p>{sinEstado>0?"Los paquetes sin estado confirmado se mostrarán al actualizar la lectura.":"Puedes cambiar los filtros para ver más resultados."}</p></div>:
    <div className="gc-export-table" role="region" aria-label="Paquetes para exportar" tabIndex={0}>
      <table><thead><tr><th className="gc-col-check" scope="col">Sel.</th><th scope="col">Almacén / Tracking</th><th scope="col">Referencia</th><th scope="col">Recepción</th><th scope="col">Estado</th><th scope="col">Darío Import</th><th scope="col">Tipo</th><th scope="col">Embalaje</th><th scope="col">Peso</th><th scope="col">Medidas L × A × H</th><th scope="col">Revisión</th></tr></thead><tbody>
      {visible.map(({r,data})=>{
        const errors=erroresExportacionGlobal(data), status=estadoProveedor(r), dario=estadoDario({r,data},verificaciones);
        return <tr key={r.id} className={seleccion[r.id]?"is-selected":""}>
          <td className="gc-col-check"><input type="checkbox" aria-label={"Seleccionar almacén "+r.almacen_id} checked={!!seleccion[r.id]} onChange={e=>setSeleccion(old=>({...old,[r.id]:e.target.checked}))}/></td>
          <td className="gc-col-id"><b>#{r.almacen_id}</b><small>{r.tracking}</small></td>
          <td data-label="Referencia">{r.detalle?.referencia_global||r.nombre_global||"—"}</td>
          <td data-label="Recepción" className="gc-nowrap">{r.fecha_miami?.slice(0,10)||"—"}</td>
          <td data-label="Estado"><span className={"gc-state-pill gc-status-"+status.code}><i aria-hidden="true"/>{status.label}</span></td>
          <td data-label="Darío Import"><span className={"gc-state-pill "+(dario.estado==="registrado"?"gc-status-in_country":dario.estado==="no_encontrado"?"gc-status-on_hand":"gc-status-in_transit")}><i aria-hidden="true"/>{DARIO_LABELS[dario.estado]}</span>{dario.verificado_en&&<small>{new Date(dario.verificado_en).toLocaleDateString("es-NI",{timeZone:"America/Managua"})}</small>}</td>
          <td data-label="Tipo">{Number(data.ShipmentTypeCode)===2?"Aéreo":Number(data.ShipmentTypeCode)===1?"Marítimo":"—"}</td>
          <td data-label="Embalaje"><select className="gc-package-select" aria-label={"Embalaje almacén "+r.almacen_id} aria-invalid={errors.includes("PackageTypeCode")||undefined} value={data.PackageTypeCode??""} onChange={e=>field(r.id,"PackageTypeCode",e.target.value)}><option value="">Seleccionar…</option><option value="1">Caja</option><option value="2">Bolsa</option></select></td>
          <td data-label="Peso" className="gc-numeric">{data.WeightLb!==""?data.WeightLb+" lb":"—"}</td>
          <td data-label="Medidas" className="gc-numeric">{[data.LengthIn,data.WidthIn,data.HeightIn].every(x=>x!=="")?[data.LengthIn,data.WidthIn,data.HeightIn].join(" × "):"—"}</td>
          <td className="gc-col-review"><span className={"gc-review-status "+(errors.length?"is-pending":"is-ready")}>{errors.length?<AlertTriangle size={14}/>:<CheckCircle2 size={14}/>} {errors.length?errors.length+" por revisar":"Listo"}</span><button type="button" className="btn btn-ghost gc-review-btn" onClick={()=>setAbierto(r.id)}>{errors.length?"Revisar":"Editar"}</button></td>
        </tr>;
      })}
      </tbody></table>
    </div>}

    {selected.length>0&&<div className="gc-export-bulk">
      <div className="gc-export-section-label"><strong>Embalaje de seleccionados</strong><span>{incomplete.length?incomplete.length+" por revisar":"Listos para descargar"}</span></div>
      <div className="gc-export-bulk-grid">
        <div className="gc-export-bulk-item"><strong>Guía y dimensiones automáticas</strong><p>Usamos el ID de almacén como guía y las medidas en orden largo × ancho × alto. Solo necesitas revisar los datos faltantes o inválidos.</p></div>
        <div className="gc-export-bulk-item"><label htmlFor="gc-bulk-packaging">Cambiar embalaje en conjunto</label><p>Bolsa por defecto si Global Connection no indica el embalaje. Puedes cambiarlo por paquete o aplicar otro a todos los seleccionados.</p><div className="gc-bulk-input"><select id="gc-bulk-packaging" value={embalajeMasivo} onChange={e=>setEmbalajeMasivo(e.target.value)}><option value="">Seleccionar…</option><option value="1">Caja</option><option value="2">Bolsa</option></select><button type="button" className="btn btn-secondary" disabled={!embalajeMasivo} onClick={aplicarEmbalaje}>Aplicar a {selected.length}</button></div></div>
      </div>
    </div>}

    {editRow&&<dialog ref={dialogRef} className="gc-export-dialog" aria-labelledby="gc-editor-title" onCancel={cerrarEditor} onClose={cerrarEditor}>
      <header className="gc-editor-header"><div><h3 id="gc-editor-title">Revisar almacén #{editRow.r.almacen_id}</h3><p>Los cambios se aplican únicamente al Excel.</p></div><button type="button" className="btn btn-ghost" aria-label="Cerrar revisión" onClick={cerrarEditor}><X size={22}/></button></header>
      <div className="gc-editor-content">
        {editRow.r.detalle?.logistica_global?.filas?.length>0&&<p className="gc-editor-original"><strong>Medidas originales:</strong> {editRow.r.detalle.logistica_global.filas.map(f=>f.medidas||"Sin medidas").join(" / ")}</p>}
        {[["Identificación y transporte",COLUMNAS_GLOBAL.slice(0,6)],["Peso, dimensiones y carga",COLUMNAS_GLOBAL.slice(6)]].map(([title,keys])=><section className="gc-editor-group" key={title}><h4>{title}</h4><div className="gc-export-fields">{keys.map(key=><label key={key}>{labels[key]}
          {key==="ShipmentTypeCode"||key==="PackageTypeCode"?<select aria-invalid={editErrors.includes(key)||undefined} value={editRow.data[key]??""} onChange={e=>field(editRow.r.id,key,e.target.value)}><option value="">Seleccionar…</option><option value="1">{key==="ShipmentTypeCode"?"Marítimo":"Caja"}</option><option value="2">{key==="ShipmentTypeCode"?"Aéreo":"Bolsa"}</option></select>:
            <input aria-invalid={editErrors.includes(key)||undefined} type={COLUMNAS_GLOBAL.indexOf(key)>=4?"number":"text"} min={0} step="any" value={editRow.data[key]??""} onChange={e=>field(editRow.r.id,key,e.target.value)}/>}
        </label>)}</div></section>)}
        {editErrors.length>0&&<p className="gc-export-alert"><AlertTriangle size={17}/> Pendiente: {editErrors.map(k=>labels[k]||k).join(", ")}</p>}
      </div>
      <footer className="gc-editor-footer"><button type="button" className="btn btn-primary" onClick={cerrarEditor}>Terminar revisión</button></footer>
    </dialog>}

    <footer className="gc-export-footer">
      <div className="gc-export-total"><strong>{selected.length} paquetes seleccionados</strong><span>{selected.length===0?"Selecciona los paquetes que deseas exportar.":incomplete.length?incomplete.length+" requieren revisión": "Listos para descargar"}</span></div>
      <div className="gc-export-footer-actions">
        {incomplete.length>0&&<button type="button" className="btn btn-secondary" onClick={()=>setAbierto(incomplete[0].r.id)}>Revisar pendientes</button>}
        <button type="button" className="btn btn-primary gc-export-download" disabled={!selected.length||incomplete.length>0||cargandoDario||verificandoDario} onClick={exportar}><Download size={18}/> Descargar Excel</button>
      </div>
    </footer>
  </section>;
}
