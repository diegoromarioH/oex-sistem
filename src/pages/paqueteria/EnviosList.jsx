// src/pages/paqueteria/EnviosList.jsx
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { exportarEnviosExcel } from "../../services/excelService";
import { PIPELINE_MANAGUA, PIPELINE_OMETEPE } from "../../utils/estadosEnvio";
import EnvioItem from "./EnvioItem";
import { numero } from "../../utils/numero";
import { generarEstadoCuentaCliente } from "../../services/pdfService";

// En Recibos solo interesan los estados operativos desde Bodega OEX.
// La creación del recibo sigue permitida desde Tránsito Managua/Ometepe.
const desdeBodega = (pipeline) => pipeline.slice(Math.max(pipeline.indexOf("Bodega OEX"), 0));
const TODOS_LOS_ESTADOS = [...new Set([...desdeBodega(PIPELINE_MANAGUA), ...desdeBodega(PIPELINE_OMETEPE)])];

export default function EnviosList({ envios, auditLog, rol, tarifas, empresa, cuentasDinero = [], auth, mostrarToast, cargarDatos, onToggleGenerar, children }) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [filtroPago, setFiltroPago] = useState("");
  const [filtroTipo, setFiltroTipo] = useState("");
  const [filtroDestino, setFiltroDestino] = useState("");
  const [seleccionados, setSeleccionados] = useState(new Set());
  const [modoEstadoCuenta, setModoEstadoCuenta] = useState(false);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return envios.filter((e) =>
      (!filtroEstado || e.estado === filtroEstado) &&
      (!filtroPago || (filtroPago === "pagado" ? numero(e.saldo) <= 0.005 : numero(e.saldo) > 0.005)) &&
      (!filtroDestino || e.destino === filtroDestino) &&
      (!filtroTipo || (e.trackings || []).some((t) => (t.tipoEnvio || e.tipoEnvio) === filtroTipo) || e.tipoEnvio === filtroTipo) &&
      (!q ||
        (e.cliente || "").toLowerCase().includes(q) ||
        (e.numero || "").toLowerCase().includes(q) ||
        (e.clienteCodigo || "").toLowerCase().includes(q) ||
        (e.trackings || []).some((t) => String(t.codigo || t.tracking || "").toLowerCase().includes(q) || String(t.almacenId || "").toLowerCase().includes(q)))
    );
  }, [envios, busqueda, filtroEstado, filtroPago, filtroTipo, filtroDestino]);

  const pendientesVisibles = filtrados.filter((e) => numero(e.saldo) > 0.005);
  const recibosSeleccionados = envios.filter((e) => seleccionados.has(e.id) && numero(e.saldo) > 0.005);
  const clientesSeleccionados = [...new Set(recibosSeleccionados.map((e) => e.clienteId || e.clienteCodigo || e.cliente))];
  const toggleSeleccion = (id) => setSeleccionados((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const seleccionarPendientesVisibles = () => setSeleccionados(new Set(pendientesVisibles.map((e) => e.id)));
  const alternarEstadoCuenta = () => { setModoEstadoCuenta((v) => !v); setSeleccionados(new Set()); };
  const generarEstadoCuenta = () => {
    if (!recibosSeleccionados.length) return mostrarToast("Selecciona al menos un recibo pendiente.", "warning");
    if (clientesSeleccionados.length !== 1) return mostrarToast("El estado de cuenta debe contener recibos de un solo cliente.", "warning");
    generarEstadoCuentaCliente({ cliente: { nombre: recibosSeleccionados[0].cliente }, recibos: recibosSeleccionados, empresa });
  };

  const hayFiltros = busqueda || filtroEstado || filtroPago || filtroTipo || filtroDestino;
  const limpiarFiltros = () => {
    setBusqueda("");
    setFiltroEstado("");
    setFiltroPago("");
    setFiltroTipo("");
    setFiltroDestino("");
  };

  return (
    <div className="card recibos-card">
      <div className="recibos-crear">
        <div>
          <h3>Recibos de paquetería</h3>
          <p>Seleccioná un cliente y los trackings que querés incluir.</p>
        </div>
        <button
          type="button"
          className={`btn recibos-crear-boton ${children ? "btn-ghost" : "btn-primary"}`}
          aria-expanded={Boolean(children)}
          aria-controls="formulario-nuevo-recibo"
          onClick={onToggleGenerar}
        >
          {!children && <Plus size={20} aria-hidden="true" />}
          {children ? "Cerrar formulario" : "Generar recibo"}
        </button>
      </div>

      <div id="formulario-nuevo-recibo" className="recibos-formulario" hidden={!children}>
        {children}
      </div>

      <div className="page-title recibos-title">
        <div><h3>Historial de recibos</h3><small>{filtrados.length} de {envios.length} recibos</small></div>
        <div className="recibos-acciones">
          {modoEstadoCuenta && <button type="button" className="btn btn-ghost" onClick={seleccionarPendientesVisibles}>Seleccionar pendientes</button>}
          <button type="button" className={modoEstadoCuenta ? "btn btn-primary" : "btn"} onClick={alternarEstadoCuenta}>
            {modoEstadoCuenta ? "Cancelar estado de cuenta" : "Estado de cuenta"}
          </button>
          {modoEstadoCuenta && <button type="button" className="btn" disabled={!recibosSeleccionados.length} onClick={generarEstadoCuenta}>Generar estado de cuenta ({recibosSeleccionados.length})</button>}
          <button type="button" className="btn recibos-exportar" onClick={() => exportarEnviosExcel(filtrados)}>Exportar Excel</button>
        </div>
      </div>

      <div className="recibos-toolbar">
        <input className="input input-sm recibos-search" placeholder="Buscar cliente, número, tracking o ID almacén" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />

        <div className="tracking-filter-group" aria-label="Filtrar recibos por tipo de envío">
          {[["", "Todos"], ["Aéreo", "Aéreos"], ["Marítimo", "Marítimos"]].map(([valor, etiqueta]) => (
            <button key={etiqueta} type="button" className={`tracking-filter-btn ${filtroTipo === valor ? "active" : ""}`} onClick={() => setFiltroTipo(valor)}>{etiqueta}</button>
          ))}
        </div>

        <div className="tracking-filter-group destino" aria-label="Filtrar recibos por destino">
          {[["", "Todos"], ["Managua", "Managua"], ["Ometepe", "Ometepe"]].map(([valor, etiqueta]) => (
            <button key={etiqueta} type="button" className={`tracking-filter-btn ${filtroDestino === valor ? "active" : ""}`} onClick={() => setFiltroDestino(valor)}>{etiqueta}</button>
          ))}
        </div>

        <div className="tracking-filter-group recibos-pago" aria-label="Filtrar recibos por pago">
          {[["", "Todos"], ["pagado", "Pagados"], ["pendiente", "Saldo pendiente"]].map(([valor, etiqueta]) => (
            <button key={etiqueta} type="button" className={`tracking-filter-btn ${filtroPago === valor ? "active" : ""}`} onClick={() => setFiltroPago(valor)}>{etiqueta}</button>
          ))}
        </div>

        <select className="input input-sm recibos-estado" value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          {TODOS_LOS_ESTADOS.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>

        {hayFiltros && <button className="btn btn-ghost recibos-limpiar" onClick={limpiarFiltros}>Limpiar</button>}
      </div>

      <div className="list recibos-list">
        {filtrados.map((e) => (
          <div key={e.id} style={{ display: "grid", gridTemplateColumns: modoEstadoCuenta && numero(e.saldo) > 0.005 ? "28px minmax(0,1fr)" : "1fr", gap: 8, alignItems: "start" }}>{modoEstadoCuenta && numero(e.saldo) > 0.005 && <input type="checkbox" aria-label={`Seleccionar ${e.numero}`} checked={seleccionados.has(e.id)} onChange={() => toggleSeleccion(e.id)} style={{ marginTop: 18 }} />}<EnvioItem envio={e} auditLog={auditLog} rol={rol} tarifas={tarifas} empresa={empresa} cuentasDinero={cuentasDinero} auth={auth} mostrarToast={mostrarToast} cargarDatos={cargarDatos} mostrarPipeline={false} mostrarTrackingsDirectos /></div>
        ))}
        {filtrados.length === 0 && <p>No hay envíos que coincidan.</p>}
      </div>
    </div>
  );
}
