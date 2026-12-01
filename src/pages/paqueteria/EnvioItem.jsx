// src/pages/paqueteria/EnvioItem.jsx
import { useId, useRef, useState } from "react";
import { Eye, FileDown, Settings2, X } from "lucide-react";
import { limpiarTelefono } from "../../utils/clientes";
import { numero } from "../../utils/numero";
import { tarifaPorTipoEnvio } from "../../utils/calculosPaqueteria";
import { actualizarTrackingEnvio, actualizarEstadoEnvio, eliminarEnvio } from "../../services/enviosService";
import { generarDetalleEnvio } from "../../services/pdfService";
import { confirmarAccionCritica } from "../../services/coreService";
import { estadosPorDestino, badgeEstado, esListoParaRetirar } from "../../utils/estadosEnvio";
import Timeline from "../../components/Timeline";
import FormularioSaldarEnvio from "../../components/FormularioSaldarEnvio";
import ResumenRecibo from "./ResumenRecibo";
import PipelineProgress from "../../components/PipelineProgress";

const fechaRecibo = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "short", timeStyle: "medium", timeZone: "America/Managua"
});
const monedaRecibo = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default function EnvioItem({ envio, auditLog, rol, tarifas, empresa, cuentasDinero = [], auth, mostrarToast, cargarDatos, mostrarPipeline = true, mostrarTrackingsDirectos = false }) {
  const [expandido, setExpandido] = useState(false);
  const [trackingsAbiertos, setTrackingsAbiertos] = useState(false);
  const tituloTrackingsId = useId();
  const ventanaTrackings = useRef(null);
  const trackings = envio.trackings ?? [];
  const descargarPdf = () => generarDetalleEnvio(envio, tarifas, empresa);
  const tieneSaldo = numero(envio.saldo) > 0;
  const listo = esListoParaRetirar(envio.estado);
  const mostrarCobro = listo || (envio.estado === "Entregado" && tieneSaldo);
  const etiquetaCobro = tieneSaldo ? "Saldar y marcar retirado" : "Marcar retirado";
  const telefono = limpiarTelefono(envio.contacto);
  const whatsappUrl = /^[1-9][0-9]{7,14}$/.test(telefono) ? `https://wa.me/${telefono}` : null;
  const mensajeEstado = `Hola ${envio.cliente}, tu envío ${envio.numero} está en estado: ${envio.estado}.`;

  const guardarPeso = async (i, campo, valor) => {
    try {
      await actualizarTrackingEnvio({ envio, trackingIndex: i, field: campo, value: valor, tarifas, auth });
      cargarDatos();
    } catch (err) {
      mostrarToast(err.message || "No se pudo actualizar el tracking.", "error");
    }
  };

  const cambiarEstado = async (nuevoEstado) => {
    const pipeline = estadosPorDestino(envio.destino);
    const idxActual = pipeline.indexOf(envio.estado);
    const idxNuevo = pipeline.indexOf(nuevoEstado);
    const idxBodega = pipeline.indexOf("Bodega OEX");
    const reciboNuevoDesdeBodega = idxActual >= idxBodega;

    if (reciboNuevoDesdeBodega && idxNuevo !== -1 && idxNuevo < idxBodega) {
      mostrarToast("Un recibo que ya está en Bodega OEX no puede retroceder a estados anteriores a Bodega OEX.", "warning");
      return;
    }
    if (idxActual !== -1 && idxNuevo !== -1 && idxNuevo < idxActual) {
      const confirmar = window.confirm(
        `Vas a RETROCEDER el estado de "${envio.estado}" a "${nuevoEstado}".\n\nEste cambio también se aplicará a todos los trackings del recibo. ¿Seguro que quieres hacerlo?`
      );
      if (!confirmar) return;
    }

    try {
      await actualizarEstadoEnvio({
        envio, nuevoEstado, auth,
        prompts: {
          pedirMetodo: () => window.prompt("Método de pago:"),
          pedirReferencia: () => window.prompt("Referencia o comprobante:")
        }
      });
      mostrarToast(`Recibo ${envio.numero} → ${nuevoEstado}. Trackings sincronizados.`);
      cargarDatos();
    } catch (err) {
      mostrarToast(err.message || "No se pudo actualizar el estado.", "error");
    }
  };

  const eliminar = async () => {
    if (rol !== "admin") return mostrarToast("Solo un administrador puede eliminar envíos.", "error");
    if (!confirmarAccionCritica(`Vas a eliminar el recibo ${envio.numero}. Los trackings quedarán nuevamente independientes.`)) return;
    try {
      await eliminarEnvio({ envio, auth });
      mostrarToast("Recibo eliminado. Los trackings quedaron desvinculados.");
      cargarDatos();
    } catch (err) {
      mostrarToast(err.message || "No se pudo eliminar.", "error");
    }
  };

  const avisarListoParaRetirar = () => {
    generarDetalleEnvio(envio, tarifas, empresa);
    const direccion = empresa.direccionesRetiro?.[envio.estado] || "";
    const saldo = numero(envio.saldo);
    const lineas = [
      `¡Buenas noticias, ${envio.cliente}! Tu envío ${envio.numero} ya llegó y está listo para que lo retires en ${envio.estado}.`,
      direccion ? `Dirección: ${direccion}` : null,
      saldo > 0 ? `Saldo pendiente: $${saldo.toFixed(2)}` : "Sin saldo pendiente.",
      "Revisa el PDF adjunto con el detalle de tu envío. Por favor, responde este mensaje para coordinar la entrega o el retiro. ¡Muchas gracias!"
    ].filter(Boolean).join("\n");
    window.open(`${whatsappUrl}?text=${encodeURIComponent(lineas)}`, "_blank");
    mostrarToast("PDF descargado — adjúntalo manualmente en el chat de WhatsApp que se abrió.");
  };

  const pipeline = estadosPorDestino(envio.destino);
  const idxBodega = pipeline.indexOf("Bodega OEX");
  const idxActual = pipeline.indexOf(envio.estado);
  const estadosRecibo = (idxActual >= idxBodega ? pipeline.slice(Math.max(idxBodega, 0)) : pipeline).filter((e) => e !== "Entregado");

  const selectorEstado = envio.estado !== "Entregado" && (
    <label className="recibo-cambiar-estado">
      <span>Cambiar estado</span>
      <select className="input input-sm" value={envio.estado} onChange={(e) => cambiarEstado(e.target.value)}>
        {!estadosRecibo.includes(envio.estado) && <option value={envio.estado}>{envio.estado}</option>}
        {estadosRecibo.map((estado) => <option key={estado} value={estado}>{estado}</option>)}
      </select>
    </label>
  );

  const fecha = envio.fechaISO ? new Date(envio.fechaISO) : null;
  const fechaMostrada = fecha && !Number.isNaN(fecha.valueOf()) && String(envio.fechaISO).includes("T")
    ? fechaRecibo.format(fecha)
    : envio.fecha || envio.fechaISO || "—";
  const total = numero(envio.total);
  const descuento = Math.max(numero(envio.descuento), 0);
  const subtotal = total === 0 && descuento > 0
    ? trackings.reduce((suma, tracking) => suma + numero(tracking.peso) * tarifaPorTipoEnvio(tarifas, envio, tracking.tipoEnvio || envio.tipoEnvio), 0)
    : total + descuento;

  const contenidoTrackings = (
    <div className="mini-tracking-list recibo-panel">
      <h4>Trackings vinculados ({trackings.length})</h4>
      {trackings.length === 0 && <p>Este recibo no tiene trackings vinculados.</p>}
      {trackings.map((t, i) => (
        <div className="mini-tracking-row" key={i}>
          <b>{t.tracking || t.codigo || "Sin código"}</b>
          {t.almacenId && <span className="badge badge-info">Almacén: {t.almacenId} (interno)</span>}
          <span className="badge badge-neutral">{t.tipoEnvio || envio.tipoEnvio}</span>
          <span className={`badge ${badgeEstado(t.estado || envio.estado)}`}>{t.estado || envio.estado}</span>
          <input
            className="input input-tiny"
            type="number"
            defaultValue={t.peso}
            placeholder="Peso lb"
            onBlur={(e) => e.target.value !== String(t.peso) && guardarPeso(i, "peso", e.target.value)}
          />
          <input className="input input-sm" maxLength={160} defaultValue={t.nota || ""} placeholder="Nota del tracking" onBlur={(e) => e.target.value !== String(t.nota || "") && guardarPeso(i, "nota", e.target.value.slice(0,160))} />
        </div>
      ))}
    </div>
  );

  return (
    <article className="recibo-operativo">
      <ResumenRecibo envio={envio} />
      {mostrarPipeline && <PipelineProgress estado={envio.estado} destino={envio.destino} />}
      {mostrarCobro && <FormularioSaldarEnvio envio={envio} cuentasDinero={cuentasDinero} empresa={empresa} auth={auth} mostrarToast={mostrarToast} cargarDatos={cargarDatos} etiquetaBoton={etiquetaCobro} />}
      <div className="recibo-acciones">
        {mostrarTrackingsDirectos && (
          <>
            <button
              type="button"
              className="btn recibo-ver-trackings"
              aria-haspopup="dialog"
              onClick={() => {
                ventanaTrackings.current.showModal();
                setTrackingsAbiertos(true);
              }}
            >
              <Eye size={18} aria-hidden="true" />
              Ver detalle
              <span className="recibo-tracking-cantidad">{trackings.length}</span>
            </button>
            <button type="button" className="btn recibo-descargar-pdf" onClick={descargarPdf}>
              <FileDown size={17} aria-hidden="true" />
              Descargar PDF
            </button>
          </>
        )}
        {whatsappUrl && <a className="btn btn-whatsapp" href={`${whatsappUrl}?text=${encodeURIComponent(mensajeEstado)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
        <button type="button" className={`btn ${!mostrarTrackingsDirectos && !mostrarCobro && envio.estado !== "Entregado" ? "btn-primary" : "btn-ghost"}`} aria-expanded={expandido} onClick={() => setExpandido((v) => !v)}>
          <Settings2 size={17} aria-hidden="true" />
          {expandido ? "Cerrar gestión" : "Gestionar recibo"}
        </button>
      </div>

      {mostrarTrackingsDirectos && selectorEstado}

      {mostrarTrackingsDirectos ? (
        <dialog
          ref={ventanaTrackings}
          className="recibo-trackings-dialog"
          aria-labelledby={tituloTrackingsId}
          onClose={() => setTrackingsAbiertos(false)}
        >
          <header className="recibo-trackings-cabecera">
            <div>
              <h3 id={tituloTrackingsId}>Detalles de recibo</h3>
              <p>{[envio.numero, envio.cliente].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" className="btn btn-ghost" aria-label="Cerrar ventana" onClick={() => ventanaTrackings.current.close()}>
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          {trackingsAbiertos && (
            <div className="recibo-detalle-cuerpo">
              <dl className="recibo-detalle-meta">
                <div><dt>Fecha</dt><dd>{fechaMostrada}</dd></div>
                <div><dt>Estado</dt><dd><span className={`badge ${badgeEstado(envio.estado)}`}>{envio.estado || "—"}</span></dd></div>
              </dl>
              <dl className="recibo-detalle-totales">
                <div><dt>Subtotal paquetes</dt><dd>{monedaRecibo.format(subtotal)}</dd></div>
                {descuento > 0 && <div><dt>Descuento</dt><dd>−{monedaRecibo.format(Math.min(descuento, subtotal))}</dd></div>}
                <div className="recibo-detalle-total"><dt>Total final</dt><dd>{monedaRecibo.format(total)}</dd></div>
              </dl>
              <h4>Paquetes vinculados ({trackings.length})</h4>
              {trackings.length === 0 ? <p>Este recibo no tiene paquetes vinculados.</p> : (
                <ul className="recibo-detalle-paquetes">
                  {trackings.map((tracking, indice) => {
                    const codigo = tracking.tracking || tracking.codigo;
                    const almacen = tracking.almacenId;
                    const informacion = [tracking.tipoEnvio || envio.tipoEnvio, tracking.estado || envio.estado].filter(Boolean).join(" · ");
                    return (
                      <li key={tracking.id ?? indice}>
                        <div><strong>{almacen || codigo || "Sin código"}</strong><strong>{numero(tracking.peso).toLocaleString("en-US", { maximumFractionDigits: 2 })} lb</strong></div>
                        {informacion && <small>{informacion}</small>}
                        {almacen && codigo && String(almacen) !== String(codigo) && <small>Tracking: {codigo}</small>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </dialog>
      ) : expandido && contenidoTrackings}

      {expandido && (
        <div className="recibo-panel">
          <div className="recibo-acciones">
            {!mostrarTrackingsDirectos && selectorEstado}
            {!mostrarTrackingsDirectos && <button type="button" className="btn" onClick={descargarPdf}>Descargar PDF</button>}
            {whatsappUrl && listo && <button type="button" className="btn" onClick={avisarListoParaRetirar} title="Descarga el PDF para adjuntarlo en WhatsApp">Avisar retiro y descargar PDF</button>}
            {rol === "admin" && <button type="button" className="btn btn-danger" onClick={eliminar}>Eliminar</button>}
          </div>
          {!mostrarCobro && <FormularioSaldarEnvio envio={envio} cuentasDinero={cuentasDinero} empresa={empresa} auth={auth} mostrarToast={mostrarToast} cargarDatos={cargarDatos} />}
          {mostrarTrackingsDirectos && contenidoTrackings}
        </div>
      )}

      {expandido && <Timeline auditLog={auditLog} modulo="Paquetería" registroCodigo={envio.numero} />}
    </article>
  );
}
