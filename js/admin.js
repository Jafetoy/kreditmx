function mostrarConfirmacionSistema(mensaje) {
    const dialogo = document.getElementById("kxActionConfirmDialog");
    const texto = document.getElementById("kxActionConfirmMessage");
    const cancelar = document.getElementById("kxActionConfirmCancel");
    const aceptar = document.getElementById("kxActionConfirmAccept");

    if (!dialogo || !texto || !cancelar || !aceptar || typeof dialogo.showModal !== "function") {
        return Promise.resolve(false);
    }

    texto.textContent = String(mensaje || "¿Deseas continuar?");

    return new Promise((resolve) => {
        let resuelto = false;
        const finalizar = (confirmado) => {
            if (resuelto) return;
            resuelto = true;
            cancelar.onclick = null;
            aceptar.onclick = null;
            dialogo.oncancel = null;
            dialogo.onclose = null;
            if (dialogo.open) dialogo.close();
            resolve(confirmado);
        };

        cancelar.onclick = () => finalizar(false);
        aceptar.onclick = () => finalizar(true);
        dialogo.oncancel = (evento) => {
            evento.preventDefault();
            finalizar(false);
        };
        dialogo.onclose = () => finalizar(false);
        dialogo.showModal();
        cancelar.focus();
    });
}

function confirmarAccion(mensaje) {
    const confirmacion = window.KreditmxNotifications?.confirm;

    if (typeof confirmacion !== "function") {
        return mostrarConfirmacionSistema(mensaje);
    }

    try {
        return Promise.resolve(confirmacion(mensaje)).catch(() => mostrarConfirmacionSistema(mensaje));
    } catch (error) {
        return mostrarConfirmacionSistema(mensaje);
    }
}

async function generarLink() {

    const boton = document.querySelector(".btn-generar");

    if (boton) {
        boton.disabled = true;
        boton.textContent = "Generando...";
    }

    try {
        const respuesta = await fetch("/api/enlaces", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo generar el enlace.");
        }

        // Se usa la URL pública que devuelve el servidor (PUBLIC_BASE_URL),
        // para que el enlace funcione en cualquier dispositivo y red.
        document.getElementById("linkGenerado").value =
            resultado.url || `${window.location.origin}/registro/${resultado.token}`;
        document.getElementById("linkResultado").classList.remove("oculto");
        window.KreditmxNotifications?.toast("Enlace de registro generado correctamente.", "success");
    } catch (error) {
        alert(error.message);
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.textContent = "+ Generar enlace";
        }
    }
}


function copiarLink() {

    const input =
        document.getElementById(
            "linkGenerado"
        );


    navigator.clipboard.writeText(input.value)
        .then(() => {
            window.KreditmxNotifications?.toast("Enlace copiado correctamente.", "success");
        })
        .catch(() => {
            window.KreditmxNotifications?.toast("No se pudo copiar el enlace. Selecciónalo y cópialo manualmente.", "error");
        });

}


function enviarWhatsApp() {

    const link =
        document.getElementById(
            "linkGenerado"
        ).value;


    const mensaje =
        "Hola, te compartimos tu enlace para realizar tu registro: " +
        link;


    const url =
        "https://wa.me/?text=" +
        encodeURIComponent(mensaje);


    window.open(
        url,
        "_blank"
    );
    window.KreditmxNotifications?.toast("Enlace preparado para enviar por WhatsApp.", "success");

}


function cerrarSesion() {

    fetch("/api/logout", { method: "POST" })
        .finally(() => {
            // replace() evita que el panel quede en el historial: al presionar
            // "Atrás" despues de salir no se vuelve a mostrar la pagina protegida.
            window.location.replace("/");
        });
}


// ----------------------------------
// SELECTOR DE CLIENTES (NUEVO PRÉSTAMO)
// ----------------------------------

function llenarSelectorClientes(clientes, clientesConPrestamo = new Set()) {

    const selector = document.getElementById("clientePrestamo");

    if (!selector || !clientes) {
        return;
    }

    const valorActual = selector.value;

    selector.innerHTML =
        '<option value="">Seleccionar cliente</option>' +
        clientes.map((cliente) => {
            const tienePrestamo = clientesConPrestamo.has(cliente.id);

            if (tienePrestamo) {
                // El cliente ya tiene un préstamo activo: no puede obtener otro.
                return `<option value="${cliente.id}" disabled>${cliente.nombre} — ${cliente.telefono} (préstamo activo)</option>`;
            }

            return `<option value="${cliente.id}">${cliente.nombre} — ${cliente.telefono}</option>`;
        }).join("");

    // Mantener la selección si el cliente sigue disponible.
    if (valorActual && !clientesConPrestamo.has(Number(valorActual))) {
        selector.value = valorActual;
    }
}

// ----------------------------------
// MÓDULO REGISTRAR PAGOS (BASE DE DATOS)
// ----------------------------------

let prestamoPagoSeleccionado = null;
let pagosExistentes = [];
let numeroPagoPrevioLiquidacion = "";
let numeroPagoLiquidacion = "";

async function cargarPrestamosPago() {

    try {
        const respuesta = await fetch("/api/prestamos/activos");

        if (!respuesta.ok) {
            return;
        }

        const prestamos = await respuesta.json();
        const selector = document.getElementById("pagoPrestamo");

        if (!selector) {
            return;
        }

        const valorActual = selector.value;
        selector.innerHTML =
            '<option value="">Seleccionar préstamo</option>' +
            prestamos.map((prestamo) =>
                `<option value="${prestamo.id}">#${String(prestamo.id).padStart(3, "0")} — ${prestamo.nombre} (saldo: ${formatoDinero(prestamo.saldo)})</option>`
            ).join("");

        if (valorActual) {
            selector.value = valorActual;
        }

        if (!prestamos.length) {
            selector.innerHTML = '<option value="">No hay préstamos activos</option>';
        }
    } catch (error) {
        console.warn("No se pudieron cargar los préstamos para pagos.", error);
    }
}

async function seleccionarPrestamoPago() {

    const selector = document.getElementById("pagoPrestamo");
    const id = selector.value;
    const historial = document.getElementById("historialPagosDB");
    const mensaje = document.getElementById("mensajePagoDB");
    const btnLiquidar = document.getElementById("btnLiquidarPrestamoDB");

    mensaje.textContent = "";
    prestamoPagoSeleccionado = null;
    pagosExistentes = [];
    if (btnLiquidar) {
        btnLiquidar.disabled = true;
    }

    if (!id) {
        document.getElementById("pagoNumeroDB").innerHTML = '<option value="">Selecciona el pago</option>';
        document.getElementById("saldoAnteriorDB").textContent = formatoDinero(0);
        document.getElementById("pagoRealizadoDB").textContent = formatoDinero(0);
        document.getElementById("nuevoSaldoDB").textContent = formatoDinero(0);
        historial.innerHTML = `<tr><td colspan="6">Selecciona un préstamo activo.</td></tr>`;
        renderizarCalendarioPagosDB();
        return;
    }

    try {
        const respuesta = await fetch(`/api/prestamos/${id}/pagos`);

        if (!respuesta.ok) {
            throw new Error("No se pudo cargar el préstamo.");
        }

        const datos = await respuesta.json();
        prestamoPagoSeleccionado = datos;
        pagosExistentes = datos.pagos;
        if (btnLiquidar) {
            btnLiquidar.disabled = saldoPendientePagoSeleccionado() <= 0;
        }

        document.getElementById("fechaPagoDB").value = new Date().toISOString().slice(0, 10);

        // Autocompletar el monto a pagar del periodo al elegir el cliente/préstamo.
        document.getElementById("montoPagoDB").value =
            pagoPeriodoPrestamo(datos).toFixed(2);

        const selectorNumero = document.getElementById("pagoNumeroDB");
        const pagadosSet = new Set(pagosExistentes.map((pago) => pago.numero_pago));
        const opciones = ['<option value="">Selecciona el pago</option>'];

        for (let numero = 1; numero <= datos.numero_pagos; numero++) {
            const deshabilitado = pagadosSet.has(numero) ? "disabled" : "";
            opciones.push(`<option value="${numero}" ${deshabilitado}>Pago ${numero}${pagadosSet.has(numero) ? " (registrado)" : ""}</option>`);
        }

        selectorNumero.innerHTML = opciones.join("");
        renderizarHistorialPagosDB();
        renderizarCalendarioPagosDB();
        actualizarResumenPagoDB();
    } catch (error) {
        mensaje.textContent = error.message;
    }
}

function pagoPeriodoPrestamo(prestamo) {

    const total = Number(prestamo.total) || 0;
    const numeroPagos = Number(prestamo.numero_pagos) || 0;

    if (!numeroPagos) {
        return total;
    }

    return total / numeroPagos;
}

function actualizarResumenPagoDB() {

    if (!prestamoPagoSeleccionado) {
        return;
    }

    const selector = document.getElementById("pagoNumeroDB");
    const montoInput = document.getElementById("montoPagoDB");
    const numero = Number(selector.value);
    const pagoExistente = pagosExistentes.find((pago) => pago.numero_pago === numero);

    const pagadoAcumulado = pagosExistentes.reduce((total, pago) => total + pago.monto, 0);
    const saldoAnterior = Math.max(prestamoPagoSeleccionado.total - pagadoAcumulado, 0);

    // Al seleccionar un pago nuevo, se autocompleta con el pago del periodo
    // (sin superar el saldo pendiente).
    if (numero && !pagoExistente) {
        const sugerido = Math.min(pagoPeriodoPrestamo(prestamoPagoSeleccionado), saldoAnterior);
        montoInput.value = sugerido > 0 ? sugerido.toFixed(2) : "";
    }

    const monto = pagoExistente ? pagoExistente.monto : (Number(montoInput.value) || 0);

    document.getElementById("saldoAnteriorDB").textContent = formatoDinero(saldoAnterior);
    document.getElementById("pagoRealizadoDB").textContent = formatoDinero(monto);
    document.getElementById("nuevoSaldoDB").textContent = formatoDinero(Math.max(saldoAnterior - monto, 0));
}

function renderizarHistorialPagosDB() {

    const historial = document.getElementById("historialPagosDB");

    if (!historial) {
        return;
    }

    if (!pagosExistentes.length) {
        historial.innerHTML = `<tr><td colspan="6">No hay pagos registrados para este préstamo.</td></tr>`;
        return;
    }

    if (historial.dataset.edicionFechaPagoBound !== "true") {
        historial.addEventListener("click", function (evento) {
            const boton = evento.target.closest("button[data-action]");
            if (!boton) return;

            const numero = Number(boton.dataset.numeroPago);
            if (boton.dataset.action === "edit-payment-date") {
                iniciarEdicionFechaPagoDB(numero);
            } else if (boton.dataset.action === "save-payment-date") {
                guardarFechaPagoDB(numero);
            } else if (boton.dataset.action === "cancel-payment-date") {
                cancelarEdicionFechaPagoDB(numero);
            }
        });
        historial.dataset.edicionFechaPagoBound = "true";
    }

    historial.innerHTML = pagosExistentes.map((pago) => `
        <tr>
            <td data-label="Pago">${pago.numero_pago}</td>
            <td data-label="Fecha">
                <span data-payment-date-display="${pago.numero_pago}">${formatoFecha(aFechaLocal(pago.fecha_pago))}</span>
                <input type="date" data-payment-date-input="${pago.numero_pago}" value="${aISOlocal(pago.fecha_pago)}" aria-label="Nueva fecha del pago ${pago.numero_pago}" hidden>
                <button type="button" class="btn-tabla btn-editar" data-action="edit-payment-date" data-numero-pago="${pago.numero_pago}" aria-label="Editar fecha del pago ${pago.numero_pago}">Editar fecha</button>
                <span data-payment-date-controls="${pago.numero_pago}" hidden>
                    <button type="button" class="btn-tabla" data-action="save-payment-date" data-numero-pago="${pago.numero_pago}">Guardar</button>
                    <button type="button" class="btn-tabla" data-action="cancel-payment-date" data-numero-pago="${pago.numero_pago}">Cancelar</button>
                </span>
            </td>
            <td data-label="Monto">${formatoDinero(pago.monto)}</td>
            <td data-label="Saldo anterior">${formatoDinero(pago.saldo_anterior)}</td>
            <td data-label="Nuevo saldo">${formatoDinero(pago.nuevo_saldo)}</td>
            <td data-label="Estado"><span class="estado-pagado">✓ Pagado</span></td>
        </tr>
    `).join("");
}

function iniciarEdicionFechaPagoDB(numero) {
    const pago = pagosExistentes.find(
        (elemento) => Number(elemento.numero_pago) === numero
    );
    const fecha = document.querySelector(`[data-payment-date-input="${numero}"]`);
    const texto = document.querySelector(`[data-payment-date-display="${numero}"]`);
    const controles = document.querySelector(`[data-payment-date-controls="${numero}"]`);
    const botonEditar = document.querySelector(
        `button[data-action="edit-payment-date"][data-numero-pago="${numero}"]`
    );

    if (!pago || !fecha || !texto || !controles || !botonEditar) return;

    fecha.value = aISOlocal(pago.fecha_pago);
    fecha.hidden = false;
    texto.hidden = true;
    controles.hidden = false;
    botonEditar.hidden = true;
    fecha.focus();
}

function cancelarEdicionFechaPagoDB(numero) {
    const fecha = document.querySelector(`[data-payment-date-input="${numero}"]`);
    const texto = document.querySelector(`[data-payment-date-display="${numero}"]`);
    const controles = document.querySelector(`[data-payment-date-controls="${numero}"]`);
    const botonEditar = document.querySelector(
        `button[data-action="edit-payment-date"][data-numero-pago="${numero}"]`
    );

    if (fecha) fecha.hidden = true;
    if (texto) texto.hidden = false;
    if (controles) controles.hidden = true;
    if (botonEditar) botonEditar.hidden = false;
}

async function guardarFechaPagoDB(numero) {
    const fecha = document.querySelector(`[data-payment-date-input="${numero}"]`);
    const prestamoId = document.getElementById("pagoPrestamo").value;
    const mensaje = document.getElementById("mensajePagoDB");

    if (!prestamoId || !fecha || !fecha.value) {
        mensaje.textContent = "Selecciona una fecha válida para el pago.";
        return;
    }

    const boton = document.querySelector(
        `button[data-action="save-payment-date"][data-numero-pago="${numero}"]`
    );
    if (boton) {
        boton.disabled = true;
        boton.textContent = "Guardando...";
    }

    try {
        const respuesta = await fetch(
            `/api/prestamos/${prestamoId}/pagos/${numero}`,
            {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fecha_pago: fecha.value }),
            }
        );
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo actualizar la fecha del pago.");
        }

        await seleccionarPrestamoPago();
        if (!prestamoPagoSeleccionado) {
            throw new Error("La fecha se guardó, pero no se pudo recargar el historial.");
        }
        mensaje.textContent = "Fecha del pago actualizada.";
    } catch (error) {
        mensaje.textContent = error.message;
        if (boton) {
            boton.disabled = false;
            boton.textContent = "Guardar";
        }
    }
}

function renderizarCalendarioPagosDB() {

    const tabla = document.getElementById("calendarioPagosDB");

    if (!tabla) {
        return;
    }

    if (!prestamoPagoSeleccionado) {
        tabla.innerHTML = `<tr><td colspan="4">Selecciona un préstamo activo.</td></tr>`;
        return;
    }

    const p = prestamoPagoSeleccionado;
    const pagadosSet = pagosPagadosSet();
    const importeBase = p.numero_pagos ? (Number(p.total) / p.numero_pagos) : 0;
    const filas = [];

    for (let numero = 1; numero <= p.numero_pagos; numero++) {
        const pagado = pagadosSet.has(numero);
        const fecha = obtenerFechaPago(numero, {
            fechaInicio: new Date(p.fecha_inicio + "T00:00:00"),
            periodicidad: p.periodicidad,
            pagos: pagosExistentes,
        });
        filas.push(`
            <tr>
                <td data-label="Pago">${numero}</td>
                <td data-label="Fecha">${formatoFecha(fecha)}</td>
                <td data-label="Importe">${formatoDinero(importeBase)}</td>
                <td data-label="Estado">${pagado
                    ? '<span class="estado-pagado">✓ Pagado</span>'
                    : '<span class="estado pendiente">Pendiente</span>'}</td>
            </tr>
        `);
    }

    tabla.innerHTML = filas.join("");
}

async function registrarPagoDB() {

    const mensaje = document.getElementById("mensajePagoDB");
    mensaje.textContent = "";

    const prestamoId = document.getElementById("pagoPrestamo").value;
    const numero = Number(document.getElementById("pagoNumeroDB").value);
    const fecha = document.getElementById("fechaPagoDB").value;
    const monto = Number(document.getElementById("montoPagoDB").value);

    if (!prestamoId || !numero || !fecha || !monto || monto <= 0) {
        mensaje.textContent = "Selecciona el préstamo, el número de pago, la fecha y un monto válido.";
        return false;
    }

    const boton = document.getElementById("btnRegistrarPagoDB");
    boton.disabled = true;
    boton.textContent = "Registrando...";

    try {
        const respuesta = await fetch("/api/pagos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                prestamo_id: prestamoId,
                numero_pago: numero,
                fecha_pago: fecha,
                monto: monto,
            }),
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo registrar el pago.");
        }

        mensaje.textContent = `Pago registrado. Nuevo saldo: ${formatoDinero(resultado.saldo)}`;
        document.getElementById("montoPagoDB").value = "";

        await seleccionarPrestamoPago();
        await cargarPrestamosPago();
        await cargarDatosMariaDB();
        return true;
    } catch (error) {
        mensaje.textContent = error.message;
        return false;
    } finally {
        boton.disabled = false;
        boton.textContent = "Registrar pago";
    }
}

function abrirModalBienvenida() {
    const modal = document.getElementById("modalBienvenidaCredito");
    if (modal && !modal.open) {
        modal.showModal();
    }
}

function cerrarModalBienvenida() {
    const modal = document.getElementById("modalBienvenidaCredito");
    if (modal?.open) {
        modal.close();
    }
}

function irANuevoCredito() {
    cerrarModalBienvenida();
    mostrarModulo("prestamos");
    document.getElementById("clientePrestamo")?.focus();
}

function saldoPendientePagoSeleccionado() {
    if (!prestamoPagoSeleccionado) {
        return 0;
    }

    const pagado = pagosExistentes.reduce(
        (total, pago) => total + Number(pago.monto || 0),
        0
    );
    return Math.max(Number(prestamoPagoSeleccionado.total) - pagado, 0);
}

function abrirModalLiquidacion() {
    const mensaje = document.getElementById("mensajePagoDB");
    const prestamoId = document.getElementById("pagoPrestamo").value;
    if (!prestamoId || !prestamoPagoSeleccionado) {
        mensaje.textContent = "Selecciona un préstamo activo antes de liquidarlo.";
        return;
    }

    const saldo = saldoPendientePagoSeleccionado();
    const centavosSaldo = Math.round(saldo * 100);
    if (centavosSaldo <= 0) {
        mensaje.textContent = "Este préstamo no tiene saldo pendiente.";
        return;
    }

    const numerosPagados = new Set(
        pagosExistentes.map((pago) => Number(pago.numero_pago))
    );
    const numeroDisponible = Array.from(
        { length: Number(prestamoPagoSeleccionado.numero_pagos) || 0 },
        (_, indice) => indice + 1
    ).find((numero) => !numerosPagados.has(numero));
    numeroPagoLiquidacion = numeroDisponible ||
        Math.max(0, ...pagosExistentes.map((pago) => Number(pago.numero_pago) || 0)) + 1;

    const selectorNumero = document.getElementById("pagoNumeroDB");
    numeroPagoPrevioLiquidacion = selectorNumero.value;
    const existeNumero = Array.from(selectorNumero.options).some(
        (option) => Number(option.value) === numeroPagoLiquidacion
    );
    if (!existeNumero) {
        const option = document.createElement("option");
        option.value = String(numeroPagoLiquidacion);
        option.textContent = "Liquidación de saldo";
        option.dataset.liquidacion = "true";
        selectorNumero.appendChild(option);
    }
    selectorNumero.value = String(numeroPagoLiquidacion);

    document.getElementById("liquidacionSaldoPendiente").textContent = formatoDinero(saldo);
    document.getElementById("liquidacionCliente").textContent = prestamoPagoSeleccionado.cliente || "Cliente";
    document.getElementById("liquidacionMonto").value = (centavosSaldo / 100).toFixed(2);
    document.getElementById("liquidacionFecha").value = new Date().toISOString().slice(0, 10);
    document.getElementById("mensajeLiquidacion").textContent = "";
    document.getElementById("btnConfirmarLiquidacion").disabled = false;
    document.getElementById("btnConfirmarLiquidacion").textContent = "Registrar liquidación";
    document.getElementById("modalLiquidacionPrestamo").showModal();
}

function cerrarModalLiquidacion() {
    const modal = document.getElementById("modalLiquidacionPrestamo");
    if (modal?.open) {
        modal.close();
    }

    limpiarSeleccionLiquidacion();
}

function limpiarSeleccionLiquidacion() {
    const selectorNumero = document.getElementById("pagoNumeroDB");
    selectorNumero.querySelector('option[data-liquidacion="true"]')?.remove();
    if (numeroPagoPrevioLiquidacion && Array.from(selectorNumero.options).some(
        (option) => option.value === numeroPagoPrevioLiquidacion
    )) {
        selectorNumero.value = numeroPagoPrevioLiquidacion;
    }
    numeroPagoLiquidacion = "";
}

async function confirmarLiquidacion() {
    const saldo = saldoPendientePagoSeleccionado();
    const saldoCentavos = Math.round(saldo * 100);
    const monto = Number(document.getElementById("liquidacionMonto").value);
    const fecha = document.getElementById("liquidacionFecha").value;
    const montoCentavos = Math.round(monto * 100);
    const mensaje = document.getElementById("mensajeLiquidacion");

    if (!numeroPagoLiquidacion || !Number.isFinite(montoCentavos) || montoCentavos <= 0) {
        mensaje.textContent = "Ingresa un monto válido para continuar.";
        return;
    }
    if (!fecha) {
        mensaje.textContent = "Selecciona la fecha en que recibiste el pago.";
        return;
    }
    if (montoCentavos !== saldoCentavos) {
        mensaje.textContent = `Para liquidar el crédito, registra el saldo exacto de ${formatoDinero(saldo)}.`;
        return;
    }

    const boton = document.getElementById("btnConfirmarLiquidacion");
    boton.disabled = true;
    boton.textContent = "Registrando...";
    document.getElementById("pagoNumeroDB").value = String(numeroPagoLiquidacion);
    document.getElementById("fechaPagoDB").value = fecha;
    document.getElementById("montoPagoDB").value = (montoCentavos / 100).toFixed(2);

    try {
        const registrado = await registrarPagoDB();
        if (registrado) {
            cerrarModalLiquidacion();
        } else {
            mensaje.textContent = document.getElementById("mensajePagoDB").textContent ||
                "No se pudo registrar la liquidación.";
        }
    } finally {
        boton.disabled = false;
        boton.textContent = "Registrar liquidación";
    }
}

document.addEventListener("DOMContentLoaded", function () {
    document.getElementById("modalLiquidacionPrestamo")?.addEventListener(
        "close",
        limpiarSeleccionLiquidacion
    );
});

// ----------------------------------
// MÓDULO CLIENTES REGISTRADOS
// ----------------------------------

function renderizarClientesRegistrados(clientes) {

    const tabla = document.getElementById("clientesRegistradosLista");
    const contador = document.getElementById("clientesRegistradosTotal");

    if (contador) {
        contador.textContent = clientes.length;
    }

    if (!tabla) {
        return;
    }

    if (!clientes.length) {
        tabla.innerHTML = `<tr><td colspan="8">Todavía no hay clientes registrados.</td></tr>`;
        return;
    }

    tabla.innerHTML = clientes.map((cliente) => {
        const estadoClase = cliente.estado.toLowerCase().replace("_", "");
        const estadoTexto = cliente.estado === "EN_REVISION"
            ? "En revisión"
            : cliente.estado.toLowerCase().replace(/^./, (letra) => letra.toUpperCase());

        return `
            <tr data-id="${cliente.id}" data-correo="${cliente.correo || ""}">
                <td data-label="ID">#${String(cliente.id).padStart(3, "0")}</td>
                <td data-label="Cliente">${cliente.nombre}</td>
                <td data-label="Teléfono">${cliente.telefono}</td>
                <td data-label="Banco">${cliente.banco}</td>
                <td data-label="Cuenta">${cliente.cuenta}</td>
                <td data-label="Estado"><span class="estado ${estadoClase}">${estadoTexto}</span></td>
                <td data-label="Fecha">${new Date(cliente.creado_en).toLocaleDateString("es-MX")}</td>
                <td data-label="Documentos">
                    <a class="btn-tabla btn-ver" href="${cliente.foto_frente_url}" target="_blank">Frente</a>
                    <a class="btn-tabla btn-ver" href="${cliente.foto_reverso_url}" target="_blank">Reverso</a>
                    <a class="btn-tabla btn-editar" href="/cliente?id=${cliente.id}">Ficha</a>
                </td>
            </tr>
        `;
    }).join("");
}


// ----------------------------------
// BUSCADOR
// ----------------------------------

const buscador =
    document.getElementById("buscar");

let clientesDisponibles = [];

async function cargarDatosMariaDB() {

    try {
        const [resumenRespuesta, prestamosRespuesta, clientesRespuesta] = await Promise.all([
            fetch("/api/admin/resumen"),
            fetch("/api/prestamos/activos"),
            fetch("/api/clientes"),
        ]);

        if (!resumenRespuesta.ok || !prestamosRespuesta.ok || !clientesRespuesta.ok) {
            return;
        }

        const resumen = await resumenRespuesta.json();
        const prestamos = await prestamosRespuesta.json();
        const clientes = await clientesRespuesta.json();
        clientesDisponibles = clientes;

        document.getElementById("totalRegistrosCount").textContent = resumen.total_clientes;
        document.getElementById("pendientesCount").textContent = resumen.pendientes;
        document.getElementById("revisionCount").textContent = resumen.en_revision;
        document.getElementById("aprobadosCount").textContent = resumen.aprobados;
        document.getElementById("clientesActivosCount").textContent = resumen.clientes_activos;
        document.getElementById("clientesColocadosTotal").textContent = resumen.clientes_activos;

        // Clientes que ya tienen un préstamo activo (no pueden obtener otro).
        const clientesConPrestamo = new Set(
            prestamos.map((prestamo) => prestamo.cliente_id)
        );

        	renderizarClientes(clientes, clientesConPrestamo);
        llenarSelectorClientes(clientes, clientesConPrestamo);
        	renderizarClientesRegistrados(clientes);
        renderizarSolicitudes(resumen, clientes);
        	renderizarPrestamosCancelar(prestamos);

        // El resumen de capital se carga aparte para que un fallo en el fondo
        // no impida mostrar clientes y préstamos.
        cargarCapitalDisponible();

        const tabla = document.querySelector("#tablaColocados tbody");
        tabla.innerHTML = prestamos.length
            ? prestamos.map((prestamo) => `
                <tr>
                    <td data-label="Cliente">${prestamo.nombre}</td>
                    <td data-label="Préstamo original">${dinero(prestamo.monto)}</td>
                    <td data-label="Saldo pendiente">${dinero(prestamo.saldo)}</td>
                    <td data-label="Periodicidad">${prestamo.periodicidad}</td>
                    <td data-label="Estado"><span class="estado aprobado">Activo</span></td>
                    <td data-label="Acción"><a class="btn-tabla btn-ver" href="/cliente?id=${prestamo.cliente_id}">Ver cliente</a></td>
                </tr>
            `).join("")
            : `<tr><td colspan="6">No hay préstamos activos.</td></tr>`;

        // Paneles operativos de la mesa de control (presentación con datos reales).
        renderizarPanelesMesaControl(resumen, prestamos, clientes);
    } catch (error) {
        console.warn("No se pudieron cargar los datos de MariaDB.", error);
    }
}

cargarDatosMariaDB();
// Refrescar los datos cada 15 segundos para ver registros nuevos
// sin recargar la página.
setInterval(cargarDatosMariaDB, 15000);


// ------------------------------------------
// MESA DE CONTROL — PANELES OPERATIVOS (FIGMA)
// Presentación de datos reales ya cargados. No agrega endpoints ni cálculos de negocio.
// ------------------------------------------

const KX_MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

function kxTexto(id, valor) {
    const nodo = document.getElementById(id);
    if (nodo) nodo.textContent = valor;
}

function kxEscapar(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (caracter) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[caracter]);
}

function kxNumero(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : 0;
}

function kxIniciales(nombre) {
    const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return "—";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

function kxCompacto(valor) {
    const numero = kxNumero(valor);
    const absoluto = Math.abs(numero);
    const signo = numero < 0 ? "-" : "";
    if (absoluto >= 1000000) {
        return signo + "$" + (absoluto / 1000000).toFixed(2).replace(/\.?0+$/, "") + "M";
    }
    if (absoluto >= 1000) {
        return signo + "$" + (absoluto / 1000).toFixed(1).replace(/\.0$/, "") + "K";
    }
    return signo + "$" + Math.round(absoluto).toLocaleString("es-MX");
}

function kxEntero(valor) {
    return "$" + Math.round(kxNumero(valor)).toLocaleString("es-MX");
}

function kxFecha(valor) {
    if (!valor) return null;
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function kxTiempoRelativo(valor) {
    const fecha = kxFecha(valor);
    if (!fecha) return "—";
    const minutos = Math.max(0, Math.floor((Date.now() - fecha.getTime()) / 60000));
    if (minutos < 1) return "ahora";
    if (minutos < 60) return minutos + " min";
    const horas = Math.floor(minutos / 60);
    if (horas < 24) return horas + " h";
    const dias = Math.floor(horas / 24);
    if (dias < 30) return dias + " d";
    const meses = Math.floor(dias / 30);
    return meses + (meses === 1 ? " mes" : " meses");
}

function kxFechaCorta(valor) {
    const fecha = kxFecha(valor);
    if (!fecha) return "—";
    return String(fecha.getDate()).padStart(2, "0") + " " + KX_MESES[fecha.getMonth()];
}

function kxEstadoPrestamo(prestamo) {
    const fecha = kxFecha(prestamo.fecha_inicio);
    const saldo = kxNumero(prestamo.saldo);
    if (!fecha || saldo <= 0) return { texto: "AL CORRIENTE", clase: "" };
    const cuota = kxNumero(prestamo.total) / Math.max(1, kxNumero(prestamo.numero_pagos) || 1);
    const pagosHechos = cuota > 0 ? Math.max(0, Math.floor(kxNumero(prestamo.pagado) / cuota)) : 0;
    const proximo = obtenerFechaPago(pagosHechos + 1, {
        fechaInicio: prestamo.fecha_inicio,
        periodicidad: prestamo.periodicidad
    });
    const dias = Math.ceil((proximo.getTime() - Date.now()) / 86400000);
    if (dias < 0) return { texto: "ATRASADO", clase: "late" };
    if (dias <= 7) return { texto: "PRÓXIMO PAGO", clase: "soon" };
    return { texto: "AL CORRIENTE", clase: "" };
}

function kxMesesRecientes(prestamos) {
    const ahora = new Date();
    const meses = [];
    for (let desplazamiento = 5; desplazamiento >= 0; desplazamiento--) {
        const fecha = new Date(ahora.getFullYear(), ahora.getMonth() - desplazamiento, 1);
        meses.push({
            anio: fecha.getFullYear(),
            mes: fecha.getMonth(),
            etiqueta: KX_MESES[fecha.getMonth()],
            total: 0
        });
    }
    prestamos.forEach((prestamo) => {
        const fecha = kxFecha(prestamo.fecha_inicio);
        if (!fecha) return;
        const destino = meses.find((m) => m.anio === fecha.getFullYear() && m.mes === fecha.getMonth());
        if (destino) destino.total += kxNumero(prestamo.monto);
    });
    return meses;
}

function renderizarIndicadores(resumen, prestamos, clientes) {
    const cartera = prestamos.reduce((suma, p) => suma + kxNumero(p.monto), 0);
    const atrasados = prestamos.filter((p) => kxEstadoPrestamo(p).texto === "ATRASADO");
    const porRecuperar = atrasados.reduce((suma, p) => suma + kxNumero(p.saldo), 0);
    const ahora = new Date();
    const nuevasEsteMes = clientes.filter((cliente) => {
        const fecha = kxFecha(cliente.creado_en);
        return fecha && fecha.getFullYear() === ahora.getFullYear() && fecha.getMonth() === ahora.getMonth();
    }).length;

    kxTexto("kxCarteraActiva", kxCompacto(cartera));
    kxTexto("kxPersonasActivas", String(kxNumero(resumen && resumen.clientes_activos)));
    kxTexto("kxPorRecuperar", kxCompacto(porRecuperar));

    const meses = kxMesesRecientes(prestamos);
    const actual = meses[meses.length - 1] ? meses[meses.length - 1].total : 0;
    const anterior = meses[meses.length - 2] ? meses[meses.length - 2].total : 0;
    const variacion = anterior > 0 ? Math.round(((actual - anterior) / anterior) * 100) : 0;
    kxTexto("kxCarteraDelta", (variacion >= 0 ? "↑ " : "↓ ") + Math.abs(variacion) + "%");
    kxTexto("kxPersonasDelta", "+" + nuevasEsteMes);
    kxTexto("kxPorRecuperarDelta", atrasados.length + (atrasados.length === 1 ? " CUENTA" : " CUENTAS"));
}

function renderizarColocacion(prestamos) {
    const meses = kxMesesRecientes(prestamos);
    const maximoDatos = Math.max(0, ...meses.map((m) => m.total));
    const maximo = Math.max(1, maximoDatos);
    const total = meses.reduce((suma, m) => suma + m.total, 0);

    kxTexto("kxColocacionTotal", kxCompacto(total));
    kxTexto("kxEscalaAlta", kxCompacto(maximoDatos));
    kxTexto("kxEscalaMedia", kxCompacto(maximoDatos * 2 / 3));
    kxTexto("kxEscalaBaja", kxCompacto(maximoDatos / 3));

    const contenedor = document.getElementById("kxColocacionBars");
    if (!contenedor) return;
    contenedor.innerHTML = meses.map((mes, indice) => {
        const altura = Math.max(2, Math.round((mes.total / maximo) * 100));
        const actual = indice === meses.length - 1;
        const insignia = actual && mes.total > 0 ? "<b>" + kxCompacto(mes.total) + "</b>" : "";
        return '<div class="' + (actual ? "current" : "") + '">' +
            '<i style="height:' + altura + '%"></i>' +
            "<span>" + mes.etiqueta + "</span>" + insignia + "</div>";
    }).join("");
}

function renderizarDecisiones(resumen, clientes) {
    const pendientes = kxNumero(resumen && resumen.pendientes);
    const revision = kxNumero(resumen && resumen.en_revision);
    kxTexto("kxDecisionesTotal", String(pendientes + revision).padStart(2, "0"));

    const lista = document.getElementById("kxDecisionesLista");
    if (!lista) return;
    const candidatos = clientes
        .filter((cliente) => cliente.estado === "PENDIENTE" || cliente.estado === "EN_REVISION")
        .slice(0, 3);

    if (!candidatos.length) {
        lista.innerHTML = '<div class="kx-empty-row">No hay solicitudes pendientes.</div>';
        return;
    }

    lista.innerHTML = candidatos.map((cliente) => {
        const nombre = cliente.nombre ||
            [cliente.nombres, cliente.apellidos].filter(Boolean).join(" ").trim() ||
            "Cliente";
        let detalle;
        if (!cliente.tiene_comprobante_domicilio) detalle = "FALTA SELFIE";
        else if (!cliente.cuenta || !cliente.banco) detalle = "VALIDAR CUENTA CLABE";
        else detalle = cliente.estado === "PENDIENTE" ? "SOLICITUD · DOCUMENTOS RECIBIDOS" : "EN REVISIÓN";

        return '<button type="button" data-url="/cliente?id=' + encodeURIComponent(cliente.id) +
            '" onclick="window.location.href=this.dataset.url">' +
            '<span class="kx-avatar">' + kxEscapar(kxIniciales(nombre)) + "</span>" +
            "<div><strong>" + kxEscapar(nombre) + "</strong>" +
            "<small>" + kxEscapar(detalle) + "</small></div>" +
            "<em>" + kxEscapar(kxTiempoRelativo(cliente.creado_en)) + "</em>" +
            '<span aria-hidden="true">→</span></button>';
    }).join("");
}

function renderizarSolicitudes(resumen, clientes) {
    const pendientes = kxNumero(resumen && resumen.pendientes);
    const revision = kxNumero(resumen && resumen.en_revision);
    const total = pendientes + revision;

    kxTexto("kxNotificacionesBadge", String(total));
    kxTexto("kxSolicitudesRailBadge", String(total));
    kxTexto("kxSolicitudesTotal", String(total));
    kxTexto("kxSolicitudesPendientes", String(pendientes));
    kxTexto("kxSolicitudesRevision", String(revision));

    const lista = document.getElementById("kxSolicitudesLista");
    if (!lista) return;

    const candidatos = (Array.isArray(clientes) ? clientes : [])
        .filter((cliente) => cliente.estado === "PENDIENTE" || cliente.estado === "EN_REVISION")
        .sort((a, b) => {
            const fechaA = kxFecha(a.creado_en);
            const fechaB = kxFecha(b.creado_en);
            return (fechaB ? fechaB.getTime() : 0) - (fechaA ? fechaA.getTime() : 0);
        });

    if (!candidatos.length) {
        lista.innerHTML = '<div class="kx-empty-row">No hay solicitudes nuevas por revisar.</div>';
        return;
    }

    lista.innerHTML = candidatos.map((cliente) => {
        const nombre = cliente.nombre ||
            [cliente.nombres, cliente.apellidos].filter(Boolean).join(" ").trim() ||
            "Cliente";
        const esPendiente = cliente.estado === "PENDIENTE";
        let detalle;
        if (!cliente.tiene_comprobante_domicilio) detalle = "Falta documento domiciliario";
        else if (!cliente.cuenta || !cliente.banco) detalle = "Validar cuenta CLABE";
        else detalle = esPendiente ? "Documentos recibidos" : "En revisión";

        return '<article class="kx-solicitud">' +
            '<span class="kx-avatar">' + kxEscapar(kxIniciales(nombre)) + "</span>" +
            "<div><strong>" + kxEscapar(nombre) + "</strong>" +
            "<small>" + kxEscapar(detalle) + "</small></div>" +
            '<em class="kx-solicitud-estado ' + (esPendiente ? "pendiente" : "revision") + '">' +
            (esPendiente ? "Pendiente" : "En revisión") + "</em>" +
            '<span class="kx-solicitud-fecha">' + kxEscapar(kxTiempoRelativo(cliente.creado_en)) + "</span>" +
            '<a class="kx-solicitud-ir" href="/cliente?id=' + encodeURIComponent(cliente.id) +
            '">Ver ficha →</a></article>';
    }).join("");
}

function renderizarCreditosRecientes(prestamos) {
    const contenedor = document.getElementById("kxCreditosRecientes");
    if (!contenedor) return;
    const recientes = prestamos.slice().sort((a, b) => {
        const fechaA = kxFecha(a.fecha_inicio);
        const fechaB = kxFecha(b.fecha_inicio);
        return (fechaB ? fechaB.getTime() : 0) - (fechaA ? fechaA.getTime() : 0);
    }).slice(0, 5);

    if (!recientes.length) {
        contenedor.innerHTML = '<div class="kx-empty-row">No hay créditos activos recientes.</div>';
        return;
    }

    contenedor.innerHTML = recientes.map((prestamo, indice) => {
        const estado = kxEstadoPrestamo(prestamo);
        const folio = "KMX—" + String(kxNumero(prestamo.id)).padStart(4, "0");
        return '<button type="button" class="kx-ledger-row" data-url="/cliente?id=' +
            encodeURIComponent(prestamo.cliente_id) + '" onclick="window.location.href=this.dataset.url">' +
            '<span class="kx-person" data-label="Persona"><b>' + kxEscapar(kxIniciales(prestamo.nombre)) + "</b>" +
            "<strong>" + kxEscapar(prestamo.nombre || "Cliente") + "</strong></span>" +
            '<span data-label="Folio">' + folio + "</span>" +
            '<strong data-label="Monto">' + kxEntero(prestamo.monto) + "</strong>" +
            '<span data-label="Alta">' + kxFechaCorta(prestamo.fecha_inicio) + "</span>" +
            '<em class="' + estado.clase + '" data-label="Condición">' + estado.texto + "</em>" +
            '<span class="kx-row-arrow" aria-hidden="true">→</span>' +
            '<i style="--row:' + indice + '"></i></button>';
    }).join("");
}

function renderizarPanelesMesaControl(resumen, prestamos, clientes) {
    const listaPrestamos = Array.isArray(prestamos) ? prestamos : [];
    const listaClientes = Array.isArray(clientes) ? clientes : [];
    renderizarIndicadores(resumen, listaPrestamos, listaClientes);
    renderizarColocacion(listaPrestamos);
    renderizarDecisiones(resumen, listaClientes);
    renderizarCreditosRecientes(listaPrestamos);
}


// ----------------------------------
// BUSCADOR
// ----------------------------------

if (buscador) {

    buscador.addEventListener(
        "input",
        function () {

            const texto =
                this.value.toLowerCase();


            const filas =
                document.querySelectorAll(
                    "#tablaClientes tbody tr"
                );


            filas.forEach(
                function (fila) {

                    const contenido =
                        fila.textContent
                            .toLowerCase();


                    fila.style.display =
                        contenido.includes(texto)
                            ? ""
                            : "none";

                }
            );

        }
    );

}

// ==========================================
// NAVEGACION DE MODULOS Y CLIENTES
// ==========================================

function mostrarModulo(modulo) {

    document.querySelectorAll(".modulo-panel").forEach(
        (panel) => panel.classList.remove("modulo-activo")
    );

    const panel = document.getElementById(`modulo-${modulo}`);

    if (panel) {
        panel.classList.add("modulo-activo");
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

function limpiarFormularioCliente() {

    const formulario = document.getElementById("formularioCliente");

    if (formulario) {
        formulario.reset();
    }

    document.getElementById("clienteId").value = "";
}

function editarCliente(boton) {

    const fila = boton.closest("tr");
    const id = fila.dataset.id || fila.cells[0].textContent.trim().replace("#", "");
    const cliente = clientesDisponibles.find(
        (registro) => String(registro.id) === String(id)
    ) || {};

    const valor = (clave, respaldo = "") => {
        const encontrado = cliente[clave];
        return encontrado === null || encontrado === undefined
            ? respaldo
            : String(encontrado);
    };
    const asignar = (campoId, contenido) => {
        const campo = document.getElementById(campoId);
        if (campo) {
            campo.value = contenido;
        }
    };

    document.getElementById("clienteId").value = id;
    asignar("nombreCliente", valor("nombre", fila.cells[1].textContent.trim()));
    asignar("nombresCliente", valor("nombres"));
    asignar("apellidosCliente", valor("apellidos"));
    asignar("curpCliente", valor("curp"));
    asignar("fechaNacimientoCliente", valor("fecha_nacimiento"));
    asignar(
        "fechaRegistroCliente",
        cliente.creado_en ? aISOlocal(cliente.creado_en) : ""
    );
    asignar("direccionCliente", valor("direccion"));
    asignar("telefonoCliente", valor("telefono", fila.cells[2].textContent.trim()));
    asignar("correoCliente", valor("correo", fila.dataset.correo || ""));
    asignar("bancoCliente", valor("banco", fila.cells[3].textContent.trim()));
    asignar("cuentaCliente", valor("cuenta", fila.dataset.cuenta || ""));
    asignar("ingresoMensualCliente", valor("ingreso_mensual"));
    asignar("ocupacionCliente", valor("ocupacion"));

    mostrarModulo("clientes");
    document.getElementById("nombreCliente").focus();
}

async function eliminarCliente(boton) {

    const fila = boton.closest("tr");
    const nombre = fila.cells[1].textContent.trim();
    const id = fila.dataset.id || fila.cells[0].textContent.trim().replace("#", "");

    const confirmado = await confirmarAccion(`¿Eliminar el registro de ${nombre}?`);
    if (!confirmado) {
        return;
    }

    try {
        const respuesta = await fetch(`/api/clientes/${id}`, { method: "DELETE" });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo eliminar el cliente.");
        }

        fila.remove();
        cargarDatosMariaDB();
    } catch (error) {
        alert(error.message);
    }
}

function verCliente(boton) {

    const fila = boton.closest("tr");
    const id = fila.cells[0].textContent.trim().replace("#", "");
    const parametros = new URLSearchParams({
        id,
        nombre: fila.cells[1].textContent.trim(),
        telefono: fila.cells[2].textContent.trim(),
        banco: fila.cells[3].textContent.trim(),
    });

    window.location.href = `/cliente?${parametros.toString()}`;
}

const formularioCliente = document.getElementById("formularioCliente");

if (formularioCliente) {

    formularioCliente.addEventListener("submit", async function (evento) {

        evento.preventDefault();

        const id = document.getElementById("clienteId").value;
        const camposTexto = {
            nombre: "nombreCliente",
            nombres: "nombresCliente",
            apellidos: "apellidosCliente",
            curp: "curpCliente",
            fecha_nacimiento: "fechaNacimientoCliente",
            direccion: "direccionCliente",
            telefono: "telefonoCliente",
            correo: "correoCliente",
            banco: "bancoCliente",
            cuenta: "cuentaCliente",
            ocupacion: "ocupacionCliente",
        };
        const cuerpo = {};
        for (const [clave, campoId] of Object.entries(camposTexto)) {
            const campo = document.getElementById(campoId);
            cuerpo[clave] = campo ? campo.value.trim() : "";
        }
        const campoIngreso = document.getElementById("ingresoMensualCliente");
        cuerpo.ingreso_mensual = campoIngreso ? campoIngreso.value.trim() : "";

        const campoFechaRegistro = document.getElementById("fechaRegistroCliente");
        if (campoFechaRegistro && campoFechaRegistro.value) {
            cuerpo.fecha_registro = campoFechaRegistro.value;
        }

        if (!id) {
            alert("Selecciona un cliente de la tabla para modificarlo.");
            return;
        }

        try {
            const respuesta = await fetch(`/api/clientes/${id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(cuerpo),
            });
            const resultado = await respuesta.json();

            if (!respuesta.ok) {
                throw new Error(resultado.error || "No se pudo guardar el cliente.");
            }

            limpiarFormularioCliente();
            await cargarDatosMariaDB();
            mostrarModulo("clientes");
        } catch (error) {
            alert(error.message);
        }
    });
}

// ==========================================
// SISTEMA DE PRÉSTAMOS
// ==========================================

let prestamoActual = null;
let pagosRegistrados = [];


// ------------------------------------------
// FORMATEAR DINERO
// ------------------------------------------

function formatoDinero(valor) {

    return new Intl.NumberFormat(
        "es-MX",
        {
            style: "currency",
            currency: "MXN"
        }
    ).format(valor);

}


// ------------------------------------------
// FORMATEAR FECHA
// ------------------------------------------

function formatoFecha(fecha) {

    return fecha.toLocaleDateString(
        "es-MX",
        {
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        }
    );

}


// ------------------------------------------
// CALCULAR PRÉSTAMO
// ------------------------------------------

document.addEventListener("DOMContentLoaded", function () {

    const campoFechaInicio =
        document.getElementById("fechaInicio");

    if (campoFechaInicio && !campoFechaInicio.value) {
        campoFechaInicio.value = aISOlocal(new Date());
    }

});

async function generarPrestamo() {

    const cliente =
        document.getElementById(
            "clientePrestamo"
        ).value;

    const monto =
        parseFloat(
            document.getElementById(
                "montoPrestamo"
            ).value
        );

    const porcentaje =
        parseFloat(
            document.getElementById(
                "porcentaje"
            ).value
        );

    const periodicidad =
        document.getElementById(
            "periodicidad"
        ).value;

    const numeroPagos =
        parseInt(
            document.getElementById(
                "numeroPagos"
            ).value
        );

    const fechaInicioValor =
        document.getElementById(
            "fechaInicio"
        ).value;


    // --------------------------------------
    // VALIDACIONES
    // --------------------------------------

    if (!cliente) {

        alert(
            "Selecciona un cliente."
        );

        return;
    }


    if (
        !monto ||
        monto <= 0
    ) {

        alert(
            "Ingresa un monto válido."
        );

        return;
    }


    if (
        isNaN(porcentaje) ||
        porcentaje < 0
    ) {

        alert(
            "Ingresa un porcentaje válido."
        );

        return;
    }


    if (
        !numeroPagos ||
        numeroPagos < 1
    ) {

        alert(
            "Ingresa un número válido de pagos."
        );

        return;
    }


    if (!fechaInicioValor) {

        alert(
            "Selecciona la fecha de inicio."
        );

        return;
    }


    // --------------------------------------
    // CÁLCULO
    // --------------------------------------

    const interesDecimal = porcentaje / 100;

    const incremento =
        interesDecimal *
        numeroPagos/ 2 *
        monto;


    const total =
        monto + incremento;


    const pagoPorQuincena =
        total / numeroPagos;


    // --------------------------------------
    // FECHA INICIAL
    // --------------------------------------

    const fechaInicio =
        new Date(
            fechaInicioValor +
            "T00:00:00"
        );


    // --------------------------------------
    // FECHA FINAL
    // --------------------------------------

    const fechaTermino =
        obtenerFechaPago(
            numeroPagos,
            {
                fechaInicio: fechaInicio,
                periodicidad: periodicidad
            }
        );


    // --------------------------------------
    // MOSTRAR RESUMEN
    // --------------------------------------

    document.getElementById(
        "resumenMonto"
    ).textContent =
        formatoDinero(monto);


    document.getElementById(
        "resumenInteres"
    ).textContent =
        formatoDinero(incremento);


    document.getElementById(
        "resumenTotal"
    ).textContent =
        formatoDinero(total);


    document.getElementById(
        "resumenPagos"
    ).textContent =
        numeroPagos;


    document.getElementById(
        "resumenPeriodo"
    ).textContent =
        formatoDinero(pagoPorQuincena);


    document.getElementById(
        "resumenPeriodicidad"
    ).textContent =
        periodicidad === "quincenal"
            ? "Quincenal"
            : "Mensual";


    document.getElementById(
        "resumenInicio"
    ).textContent =
        formatoFecha(
            fechaInicio
        );


    document.getElementById(
        "resumenTermino"
    ).textContent =
        formatoFecha(
            fechaTermino
        );


    // --------------------------------------
    // CALENDARIO
    // --------------------------------------

    generarCalendarioPagos(
        fechaInicio,
        numeroPagos,
        periodicidad,
        pagoPorQuincena
    );


    // --------------------------------------
    // GUARDAR PRÉSTAMO ACTUAL
    // --------------------------------------

    prestamoActual = {

        cliente: cliente,

        monto: monto,

        porcentaje: porcentaje,

        incremento: incremento,

        total: total,

        numeroPagos: numeroPagos,

        pago: pagoPorQuincena,

        pagoPeriodo: pagoPorQuincena,

        pagoBase: monto / numeroPagos,

        periodicidad: periodicidad,

        fechaInicio: fechaInicio,

        fechaTermino: fechaTermino

    };

    // --------------------------------------
    // GUARDAR EN LA BASE DE DATOS
    // (descuenta del fondo disponible)
    // --------------------------------------

    const boton = document.getElementById("btnGenerarPrestamo");
    boton.disabled = true;
    boton.textContent = "Generando...";

    try {
        const respuesta = await fetch("/api/prestamos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                cliente_id: cliente,
                monto: monto,
                porcentaje: porcentaje,
                periodicidad: periodicidad,
                numero_pagos: numeroPagos,
                fecha_inicio: fechaInicioValor,
            }),
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo generar el préstamo.");
        }

        prestamoActual.id = resultado.prestamo_id;
        alert("Préstamo generado correctamente.");

        // Descargar el PDF con el calendario de pagos
        generarCalendarioPDF(prestamoActual);

        await cargarDatosMariaDB();
    } catch (error) {
        alert(error.message);
    } finally {
        boton.disabled = false;
        boton.textContent = "Generar préstamo";
    }


    // --------------------------------------
    // MOSTRAR RESULTADO
    // --------------------------------------

    document
        .getElementById(
            "resultadoPrestamo"
        )
        .classList.remove(
            "oculto"
        );

}

// ==========================================
// REGISTRO E HISTORIAL DE PAGOS
// ==========================================

function prepararRegistroPagos() {

    const selector = document.getElementById("pagoNumero");
    const fecha = document.getElementById("fechaPago");
    const monto = document.getElementById("montoPago");

    if (!selector) {
        return;
    }

    selector.innerHTML = "<option value=\"\">Selecciona el pago</option>";

    for (let numero = 1; numero <= prestamoActual.numeroPagos; numero++) {
        const opcion = document.createElement("option");
        opcion.value = numero;
        opcion.textContent = `Pago ${numero}`;
        selector.appendChild(opcion);
    }

    fecha.value = new Date().toISOString().slice(0, 10);
    monto.value = "";
    actualizarResumenPago();
    renderizarHistorialPagos();
}

function actualizarResumenPago() {

    const selector = document.getElementById("pagoNumero");
    const monto = document.getElementById("montoPago");

    if (!selector || !prestamoActual) {
        return;
    }

    const pagosTotales = pagosRegistrados.reduce(
        (total, pago) => total + pago.total,
        0
    );
    const saldoAnterior = Math.max(
        prestamoActual.total - pagosTotales,
        0
    );
    const pagoSeleccionado = pagosRegistrados.find(
        (pago) => pago.numero === Number(selector.value)
    );
    const pagoActual = pagoSeleccionado
        ? pagoSeleccionado.total
        : (Number(monto.value) || 0);

    document.getElementById("saldoAnterior").textContent = formatoDinero(saldoAnterior);
    document.getElementById("pagoRealizado").textContent = formatoDinero(pagoActual);
    document.getElementById("nuevoSaldo").textContent = formatoDinero(
        Math.max(saldoAnterior - pagoActual, 0)
    );
}

function renderizarHistorialPagos() {

    const historial = document.getElementById("historialPagos");

    if (!historial) {
        return;
    }

    if (!pagosRegistrados.length) {
        historial.innerHTML = `
            <tr>
                <td colspan="6">No hay pagos registrados.</td>
            </tr>
        `;
        return;
    }

    historial.innerHTML = pagosRegistrados.map((pago) => `
        <tr>
            <td>${pago.numero}</td>
            <td>${pago.fecha}</td>
            <td>${formatoDinero(pago.base)}</td>
            <td>${formatoDinero(pago.incremento)}</td>
            <td>${formatoDinero(pago.total)}</td>
            <td>Registrado</td>
        </tr>
    `).join("");
}

function registrarPago() {

    if (!prestamoActual) {
        alert("Primero debes calcular el préstamo.");
        return;
    }

    const numero = Number(document.getElementById("pagoNumero").value);
    const fecha = document.getElementById("fechaPago").value;
    const monto = Number(document.getElementById("montoPago").value);
    const mensaje = document.getElementById("mensajePago");

    if (!numero || !fecha || !monto || monto <= 0) {
        mensaje.textContent = "Selecciona el pago, la fecha y un monto válido.";
        return;
    }

    if (pagosRegistrados.some((pago) => pago.numero === numero)) {
        mensaje.textContent = "Ese pago ya fue registrado.";
        return;
    }

    const saldo = prestamoActual.total - pagosRegistrados.reduce(
        (total, pago) => total + pago.total,
        0
    );

    if (monto > saldo) {
        mensaje.textContent = "El pago no puede superar el saldo pendiente.";
        return;
    }

    const base = monto * prestamoActual.monto / prestamoActual.total;
    const incremento = monto - base;

    pagosRegistrados.push({
        numero,
        fecha,
        base,
        incremento,
        total: monto
    });

    pagosRegistrados.sort((a, b) => a.numero - b.numero);
    document.querySelector(`#pagoNumero option[value="${numero}"]`).disabled = true;
    document.getElementById("pagoNumero").value = "";
    document.getElementById("montoPago").value = "";
    mensaje.textContent = "Pago registrado correctamente.";
    actualizarResumenPago();
    renderizarHistorialPagos();
}

const selectorPago = document.getElementById("pagoNumero");
const montoPago = document.getElementById("montoPago");

if (selectorPago) {
    selectorPago.addEventListener("change", actualizarResumenPago);
}

if (montoPago) {
    montoPago.addEventListener("input", actualizarResumenPago);
}

// ------------------------------------------
// CALENDARIO
// ------------------------------------------

function generarCalendarioPagos(
    fechaInicio,
    numeroPagos,
    periodicidad,
    pago
) {

    const tabla =
        document.getElementById(
            "tablaPagos"
        );


    tabla.innerHTML = "";


    for (
        let i = 1;
        i <= numeroPagos;
        i++
    ) {

        const fechaPago =
            obtenerFechaPago(
                i,
                {
                    fechaInicio: fechaInicio,
                    periodicidad: periodicidad
                }
            );


        const fila =
            document.createElement(
                "tr"
            );


        fila.innerHTML = `

            <td>
                ${i}
            </td>

            <td>
                ${formatoFecha(fechaPago)}
            </td>

            <td>
                ${formatoDinero(pago)}
            </td>

        `;


        tabla.appendChild(fila);

    }

}

// ==========================================
// GENERAR RECIBO PDF
// ==========================================

function generarReciboPDF() {

    if (!prestamoActual) {

        alert(
            "Primero debes calcular el préstamo."
        );

        return;
    }


    const {
        jsPDF
    } = window.jspdf;


    const doc =
        new jsPDF();


    const p =
        prestamoActual;


    // --------------------------------------
    // ENCABEZADO
    // --------------------------------------

    doc.setFontSize(20);

    doc.setFont(undefined, "bold");

    doc.text(
        "FINANCIERA",
        105,
        20,
        {
            align: "center"
        }
    );


    doc.setFontSize(14);

    doc.text(
        "RECIBO DE PRÉSTAMO",
        105,
        30,
        {
            align: "center"
        }
    );


    doc.setFontSize(10);

    doc.setFont(undefined, "normal");

    doc.text(
        "Documento de condiciones del préstamo",
        105,
        38,
        {
            align: "center"
        }
    );


    // --------------------------------------
    // INFORMACIÓN
    // --------------------------------------

    let y = 55;


    doc.setFontSize(11);

    doc.setFont(undefined, "bold");

    doc.text(
        "Cliente:",
        20,
        y
    );


    doc.setFont(undefined, "normal");

    doc.text(
        p.cliente,
        60,
        y
    );


    y += 10;


    doc.setFont(undefined, "bold");

    doc.text(
        "Fecha de inicio:",
        20,
        y
    );


    doc.setFont(undefined, "normal");

    doc.text(
        formatoFecha(
            p.fechaInicio
        ),
        60,
        y
    );


    y += 10;


    doc.setFont(undefined, "bold");

    doc.text(
        "Fecha de término:",
        20,
        y
    );


    doc.setFont(undefined, "normal");

    doc.text(
        formatoFecha(
            p.fechaTermino
        ),
        60,
        y
    );


    // --------------------------------------
    // CONDICIONES
    // --------------------------------------

    y += 20;


    doc.setFont(undefined, "bold");

    doc.text(
        "CONDICIONES DEL PRÉSTAMO",
        20,
        y
    );


    y += 10;


    doc.setFont(undefined, "normal");

    doc.text(
        "Monto prestado:",
        20,
        y
    );

    doc.text(
        formatoDinero(p.monto),
        100,
        y
    );


    y += 8;


    doc.text(
        "Total a pagar:",
        20,
        y
    );

    doc.text(
        formatoDinero(
            p.total
        ),
        100,
        y
    );


    y += 8;


    doc.text(
        "Periodicidad:",
        20,
        y
    );

    doc.text(
        p.periodicidad === "quincenal"
            ? "Quincenal"
            : "Mensual",
        100,
        y
    );


    y += 8;


    doc.text(
        "Número de pagos:",
        20,
        y
    );

    doc.text(
        String(p.numeroPagos),
        100,
        y
    );


    y += 8;


    doc.text(
        "Pago por periodo:",
        20,
        y
    );

    doc.text(
        formatoDinero(
            p.pago
        ),
        100,
        y
    );


    // --------------------------------------
    // CALENDARIO
    // --------------------------------------

    y += 20;


    doc.setFont(undefined, "bold");

    doc.text(
        "CALENDARIO DE PAGOS",
        20,
        y
    );


    y += 10;


    doc.setFont(undefined, "bold");

    doc.text(
        "Pago",
        20,
        y
    );

    doc.text(
        "Fecha",
        60,
        y
    );

    doc.text(
        "Importe",
        120,
        y
    );


    y += 7;


    doc.setFont(undefined, "normal");


    for (
        let i = 1;
        i <= p.numeroPagos;
        i++
    ) {

        const fechaPago =
            obtenerFechaPago(
                i,
                p
            );


        doc.text(
            String(i),
            20,
            y
        );


        doc.text(
            formatoFecha(
                fechaPago
            ),
            60,
            y
        );


        doc.text(
            formatoDinero(
                p.pago
            ),
            120,
            y
        );


        y += 7;


        // Nueva página si es necesario

        if (
            y > 275 &&
            i < p.numeroPagos
        ) {

            doc.addPage();

            y = 20;

        }

    }


    // --------------------------------------
    // PIE
    // --------------------------------------

    y += 15;


    doc.setFontSize(9);

    doc.setFont(undefined, "normal");

    doc.text(
        "Este documento corresponde al resumen",
        105,
        y,
        {
            align: "center"
        }
    );


    y += 5;


    doc.text(
        "de las condiciones del préstamo.",
        105,
        y,
        {
            align: "center"
        }
    );


    // --------------------------------------
    // GUARDAR
    // --------------------------------------

    const nombreArchivo =
        `recibo-${p.cliente.replace(
            /\s+/g,
            "-"
        )}.pdf`;


    doc.save(
        nombreArchivo
    );

}

// =====================================================
// SISTEMA DE PAGOS
// =====================================================

let historialPagos = [];


// =====================================================
// FORMATO DE DINERO
// =====================================================

function dinero(valor) {

    return new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN"
    }).format(valor);

}


// =====================================================
// CARGAR PAGOS DISPONIBLES
// =====================================================

function cargarPagosDisponibles() {

    const select = document.getElementById("pagoNumero");

    if (!select) return;

    select.innerHTML = `
        <option value="">
            Selecciona el pago
        </option>
    `;


    if (!prestamoActual) return;


    const numeroPagos = Number(
        prestamoActual.numeroPagos
    );


    for (let i = 1; i <= numeroPagos; i++) {

        const yaPagado = historialPagos.some(
            pago => pago.numero === i
        );


        if (!yaPagado) {

            const option =
                document.createElement("option");

            option.value = i;

            option.textContent =
                `Pago ${i} de ${numeroPagos}`;

            select.appendChild(option);

        }

    }

}


// =====================================================
// ACTUALIZAR MONTO DEL PAGO
// =====================================================

function actualizarMontoPago() {

    if (!prestamoActual) return;


    const montoPago =
        Number(prestamoActual.pagoPeriodo || 0);


    document.getElementById("montoPago").value =
        montoPago.toFixed(2);


    actualizarResumenPago();

}


// =====================================================
// ACTUALIZAR RESUMEN
// =====================================================

function actualizarResumenPago() {

    if (!prestamoActual) return;


    const montoTotal =
        Number(prestamoActual.total || 0);


    const totalPagado =
        historialPagos.reduce(
            (total, pago) =>
                total + Number(pago.monto),
            0
        );


    const pago =
        Number(
            document.getElementById("montoPago").value
        ) || 0;


    const saldo =
        Math.max(
            montoTotal - totalPagado,
            0
        );


    const nuevoSaldo =
        Math.max(
            saldo - pago,
            0
        );


    document.getElementById("saldoAnterior")
        .textContent = dinero(saldo);


    document.getElementById("pagoRealizado")
        .textContent = dinero(pago);


    document.getElementById("nuevoSaldo")
        .textContent = dinero(nuevoSaldo);

}


// =====================================================
// REGISTRAR PAGO
// =====================================================

function registrarPago() {

    if (!prestamoActual) {

        alert(
            "Primero debes crear o seleccionar un préstamo."
        );

        return;

    }


    const numero =
        Number(
            document.getElementById("pagoNumero").value
        );


    const fecha =
        document.getElementById("fechaPago").value;


    const monto =
        Number(
            document.getElementById("montoPago").value
        );


    if (!numero) {

        alert(
            "Selecciona el número de pago."
        );

        return;

    }


    if (!fecha) {

        alert(
            "Selecciona la fecha del pago."
        );

        return;

    }


    if (!monto || monto <= 0) {

        alert(
            "Ingresa un monto válido."
        );

        return;

    }


    const totalPrestamo =
        Number(prestamoActual.total);


    const totalPagado =
        historialPagos.reduce(
            (total, pago) =>
                total + Number(pago.monto),
            0
        );


    const saldoAnterior =
        Math.max(
            totalPrestamo - totalPagado,
            0
        );


    if (monto > saldoAnterior) {

        alert(
            `El pago no puede ser mayor al saldo pendiente de ${dinero(saldoAnterior)}.`
        );

        return;

    }


    const pagoBase =
        Number(prestamoActual.pagoBase || 0);


    const incremento =
        Math.max(
            monto - pagoBase,
            0
        );


    const nuevoPago = {

        numero: numero,

        fecha: fecha,

        monto: monto,

        pagoBase: pagoBase,

        incremento: incremento,

        saldoAnterior: saldoAnterior,

        nuevoSaldo:
            Math.max(
                saldoAnterior - monto,
                0
            )

    };


    historialPagos.push(nuevoPago);


    historialPagos.sort(
        (a, b) => a.numero - b.numero
    );


    mostrarHistorialPagos();

    cargarPagosDisponibles();

    limpiarFormularioPago();


    document.getElementById("mensajePago")
        .textContent =
        "✓ Pago registrado correctamente.";


    document.getElementById("mensajePago")
        .style.color = "#16a34a";


    actualizarResumenPago();

}


// =====================================================
// MOSTRAR HISTORIAL
// =====================================================

function mostrarHistorialPagos() {

    const tbody =
        document.getElementById("historialPagos");


    if (!tbody) return;


    if (historialPagos.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="6">
                    No hay pagos registrados.
                </td>
            </tr>
        `;

        return;

    }


    tbody.innerHTML = "";


    historialPagos.forEach(pago => {

        const fila =
            document.createElement("tr");


        fila.innerHTML = `

            <td>
                ${pago.numero}
            </td>

            <td>
                ${formatoFechaPago(pago.fecha)}
            </td>

            <td>
                ${dinero(pago.pagoBase)}
            </td>

            <td>
                ${dinero(pago.incremento)}
            </td>

            <td>
                ${dinero(pago.monto)}
            </td>

            <td class="estado-pagado">
                ✓ Pagado
            </td>

        `;


        tbody.appendChild(fila);

    });

}


// =====================================================
// FORMATO FECHA
// =====================================================

function formatoFechaPago(fecha) {

    if (!fecha) return "";

    const partes = fecha.split("-");

    return `${partes[2]}/${partes[1]}/${partes[0]}`;

}


// =====================================================
// LIMPIAR FORMULARIO
// =====================================================

function limpiarFormularioPago() {

    document.getElementById("pagoNumero").value = "";

    document.getElementById("montoPago").value = "";

}

// =====================================================
// EVENTOS DE PAGOS
// =====================================================

document.addEventListener("DOMContentLoaded", function () {

    const selectPago =
        document.getElementById("pagoNumero");

    const montoPago =
        document.getElementById("montoPago");

    const btnRegistrar =
        document.getElementById("btnRegistrarPago");

    const btnPDF =
        document.getElementById("btnReciboPago");


    if (selectPago) {

        selectPago.addEventListener(
            "change",
            actualizarMontoPago
        );

    }


    if (montoPago) {

        montoPago.addEventListener(
            "input",
            actualizarResumenPago
        );

    }


    if (btnRegistrar) {

        btnRegistrar.addEventListener(
            "click",
            registrarPago
        );

    }


    if (btnPDF) {

        btnPDF.addEventListener(
            "click",
            generarReciboPagoPDF
        );

    }

});

// =====================================================
// GENERAR RECIBO / ESTADO DE CUENTA PDF
// =====================================================

function generarReciboPagoPDF() {

    if (!prestamoActual) {

        alert(
            "No hay un préstamo seleccionado."
        );

        return;

    }


    if (historialPagos.length === 0) {

        alert(
            "Primero debes registrar al menos un pago."
        );

        return;

    }


    const { jsPDF } =
        window.jspdf;


    const pdf =
        new jsPDF({
            orientation: "portrait",
            unit: "mm",
            format: "a4"
        });


    // ==========================================
    // DATOS DEL CLIENTE
    // ==========================================

    const cliente =
        prestamoActual.cliente ||
        "Cliente";


    const numeroCliente =
        prestamoActual.numeroCliente ||
        "N/A";


    const fechaActual =
        new Date();


    const fechaTexto =
        fechaActual.toLocaleDateString(
            "es-MX"
        );


    // ==========================================
    // ÚLTIMO PAGO
    // ==========================================

    const ultimoPago =
        historialPagos[
            historialPagos.length - 1
        ];


    // ==========================================
    // TOTALES
    // ==========================================

    const totalPrestamo =
        Number(prestamoActual.total);


    const totalPagado =
        historialPagos.reduce(
            (total, pago) =>
                total + Number(pago.monto),
            0
        );


    const saldoActual =
        Math.max(
            totalPrestamo - totalPagado,
            0
        );


    // ==========================================
    // ENCABEZADO
    // ==========================================

    pdf.setFontSize(22);

    pdf.setFont("helvetica", "bold");

    pdf.text(
        "RECIBO DIGITAL",
        15,
        20
    );


    pdf.setFontSize(12);

    pdf.setFont(
        "helvetica",
        "bold"
    );

    pdf.text(
        "COMPROBANTE DE PAGO",
        15,
        28
    );


    pdf.line(
        15,
        32,
        195,
        32
    );


    // ==========================================
    // DETALLE
    // ==========================================

    pdf.setFontSize(14);

    pdf.setFont(
        "helvetica",
        "bold"
    );

    pdf.text(
        "DETALLE",
        15,
        42
    );


    pdf.setFontSize(11);

    pdf.setFont(
        "helvetica",
        "normal"
    );


    pdf.text(
        `Cliente: ${cliente}`,
        15,
        51
    );


    pdf.text(
        `No. cliente: ${numeroCliente}`,
        15,
        58
    );


    pdf.text(
        `Fecha de corte: ${fechaTexto}`,
        15,
        65
    );


    pdf.line(
        15,
        70,
        195,
        70
    );


    // ==========================================
    // PRÉSTAMO
    // ==========================================

    pdf.setFont(
        "helvetica",
        "bold"
    );

    pdf.text(
        "RESUMEN DEL PRÉSTAMO",
        15,
        80
    );


    pdf.setFont(
        "helvetica",
        "normal"
    );


    pdf.text(
        `Monto original: ${dinero(prestamoActual.monto)}`,
        15,
        88
    );


    pdf.text(
        `Total del préstamo: ${dinero(totalPrestamo)}`,
        15,
        95
    );


    pdf.text(
        `Número de pagos: ${prestamoActual.numeroPagos}`,
        15,
        102
    );


    // ==========================================
    // PAGO REALIZADO
    // ==========================================

    pdf.setFont(
        "helvetica",
        "bold"
    );

    pdf.text(
        "PAGO REALIZADO",
        15,
        115
    );


    pdf.setFont(
        "helvetica",
        "normal"
    );


    pdf.text(
        `Pago No.: ${ultimoPago.numero} de ${prestamoActual.numeroPagos}`,
        15,
        123
    );


    pdf.text(
        `Fecha: ${formatoFechaPago(ultimoPago.fecha)}`,
        15,
        130
    );


    pdf.text(
        `Monto pagado: ${dinero(ultimoPago.monto)}`,
        15,
        137
    );


    // ==========================================
    // SALDOS
    // ==========================================

    pdf.setFont(
        "helvetica",
        "bold"
    );

    pdf.text(
        "SALDO",
        15,
        150
    );


    pdf.setFont(
        "helvetica",
        "normal"
    );


    pdf.text(
        `Saldo anterior: ${dinero(ultimoPago.saldoAnterior)}`,
        15,
        158
    );


    pdf.text(
        `Pago realizado: ${dinero(ultimoPago.monto)}`,
        15,
        165
    );


    pdf.setFont(
        "helvetica",
        "bold"
    );


    pdf.text(
        `NUEVO SALDO: ${dinero(saldoActual)}`,
        15,
        174
    );


    // ==========================================
    // PRÓXIMO PAGO
    // ==========================================

    const siguienteNumero =
        ultimoPago.numero + 1;


    if (
        siguienteNumero <=
        prestamoActual.numeroPagos
    ) {

        const siguientePago = obtenerFechaPago(
            siguienteNumero
        );


        pdf.setFont(
            "helvetica",
            "bold"
        );

        pdf.text(
            "PRÓXIMO PAGO",
            15,
            187
        );


        pdf.setFont(
            "helvetica",
            "normal"
        );


        pdf.text(
            `Pago No.: ${siguienteNumero} de ${prestamoActual.numeroPagos}`,
            15,
            195
        );


        pdf.text(
            `Fecha: ${formatoFechaPDF(siguientePago)}`,
            15,
            202
        );


        pdf.text(
            `Monto: ${dinero(prestamoActual.pagoPeriodo)}`,
            15,
            209
        );

    } else {

        pdf.setFont(
            "helvetica",
            "bold"
        );

        pdf.text(
            "PRÉSTAMO LIQUIDADO",
            15,
            195
        );

    }


    // ==========================================
    // HISTORIAL
    // ==========================================

    let posicionY = 222;


    pdf.setFont(
        "helvetica",
        "bold"
    );

    pdf.text(
        "HISTORIAL DE PAGOS",
        15,
        posicionY
    );


    posicionY += 8;


    pdf.setFontSize(9);


    pdf.text(
        "#",
        15,
        posicionY
    );

    pdf.text(
        "Fecha",
        30,
        posicionY
    );

    pdf.text(
        "Pago",
        70,
        posicionY
    );

    pdf.text(
        "Saldo",
        110,
        posicionY
    );

    pdf.text(
        "Estado",
        155,
        posicionY
    );


    posicionY += 6;


    historialPagos.forEach(
        pago => {

            pdf.setFont(
                "helvetica",
                "normal"
            );


            pdf.text(
                String(pago.numero),
                15,
                posicionY
            );


            pdf.text(
                formatoFechaPago(pago.fecha),
                30,
                posicionY
            );


            pdf.text(
                dinero(pago.monto),
                70,
                posicionY
            );


            pdf.text(
                dinero(pago.nuevoSaldo),
                110,
                posicionY
            );


            pdf.text(
                "PAGADO",
                155,
                posicionY
            );


            posicionY += 6;

        }
    );


    // ==========================================
    // TOTALES
    // ==========================================

    posicionY += 8;


    pdf.setFont(
        "helvetica",
        "bold"
    );


    pdf.text(
        `TOTAL PAGADO: ${dinero(totalPagado)}`,
        15,
        posicionY
    );


    posicionY += 7;


    pdf.text(
        `SALDO PENDIENTE: ${dinero(saldoActual)}`,
        15,
        posicionY
    );


    // ==========================================
    // PIE
    // ==========================================

    pdf.setFontSize(8);

    pdf.setFont(
        "helvetica",
        "italic"
    );


    pdf.text(
        "Este documento es un comprobante de pago.",
        15,
        280
    );


    pdf.text(
        "Conserve este comprobante para futuras referencias.",
        15,
        285
    );


    // ==========================================
    // GUARDAR
    // ==========================================

    const nombreArchivo =
        `recibo-pago-${cliente
            .replace(/[^a-zA-Z0-9]/g, "-")
            .toLowerCase()}.pdf`;


    pdf.save(nombreArchivo);

}

// ------------------------------------------
// PDF: SOLO CALENDARIO DE PAGOS
// (se descarga al generar un préstamo nuevo)
// ------------------------------------------

async function generarCalendarioPDF(datos) {

    try {

        const pdf = await prepararPDF(
            "CALENDARIO DE PAGOS",
            `${datos.cliente}  |  ${datos.periodicidad === "quincenal" ? "Quincenal" : "Mensual"}  |  ${datos.numeroPagos} pagos`
        );

        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(14);
        pdf.text(datos.cliente || "Cliente", 15, 56);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(98, 125, 152);
        pdf.text(
            `Inicio: ${formatoFecha(datos.fechaInicio)}   |   Término: ${formatoFecha(datos.fechaTermino)}`,
            15,
            63
        );
        pdf.setTextColor(16, 42, 67);

        tarjetaPDF(pdf, 15, 73, 55, "MONTO PRESTADO", formatoDinero(datos.monto));
        tarjetaPDF(pdf, 75, 73, 55, "TOTAL A PAGAR", formatoDinero(datos.total));
        tarjetaPDF(pdf, 135, 73, 50, "PAGO POR PERIODO", formatoDinero(datos.pago));

        tituloPDF(pdf, "CALENDARIO DE PAGOS", 116);
        pdf.setFillColor(232, 241, 251);
        pdf.roundedRect(15, 122, 180, 9, 2, 2, "F");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text("PAGO", 25, 128);
        pdf.text("FECHA", 70, 128);
        pdf.text("IMPORTE", 135, 128);

        let y = 138;

        for (let i = 1; i <= datos.numeroPagos; i++) {

            if (y > 275) {
                pdf.addPage();
                y = 22;
            }

            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(9);
            pdf.setTextColor(16, 42, 67);
            pdf.text(String(i), 25, y);
            pdf.text(formatoFecha(obtenerFechaPago(i, datos)), 70, y);
            pdf.text(formatoDinero(datos.pago), 135, y);
            pdf.setDrawColor(225, 232, 239);
            pdf.line(15, y + 4, 195, y + 4);
            y += 9;

        }

        pdf.setFontSize(8);
        pdf.setTextColor(98, 125, 152);
        pdf.text("Documento generado por Kreditmx", 15, 287);

        const nombre = `calendario-pagos-${(datos.cliente || "cliente")
            .replace(/[^a-zA-Z0-9]/g, "-")
            .toLowerCase()}.pdf`;

        pdf.save(nombre);

    } catch (error) {
        console.error("No se pudo generar el calendario PDF:", error);
    }

}

function obtenerFechaPago(numero, prestamo = prestamoActual) {

    const fecha = aFechaLocal(prestamo.fechaInicio);
    const primerPago = Array.isArray(prestamo.pagos)
        ? prestamo.pagos.find((pago) => Number(pago.numero_pago) === 1)
        : null;

    if (prestamo.periodicidad === "quincenal") {
        return fechaPagoQuincenal(
            fecha,
            numero,
            primerPago ? primerPago.fecha_pago : null
        );
    }

    if (primerPago) {
        const fechaPrimerPago = aFechaLocal(primerPago.fecha_pago);
        if (numero === 1) {
            return fechaPrimerPago;
        }
        fechaPrimerPago.setMonth(fechaPrimerPago.getMonth() + numero - 1);
        return fechaPrimerPago;
    }

    fecha.setMonth(fecha.getMonth() + numero);

    return fecha;
}

// ------------------------------------------
// DATOS DEL PRÉSTAMO PARA LOS PDF
// ------------------------------------------
// Se toman del préstamo seleccionado en el módulo
// "Registrar pagos" (base de datos) para que los PDF
// se actualicen con cada pago registrado.

function obtenerDatosPrestamoPDF() {

    if (!prestamoPagoSeleccionado) {
        return null;
    }

    const p = prestamoPagoSeleccionado;

    const pagos = (pagosExistentes || [])
        .slice()
        .sort((a, b) => a.numero_pago - b.numero_pago);

    const total = Number(p.total) || 0;
    const totalPagado = pagos.reduce(
        (acumulado, pago) => acumulado + Number(pago.monto),
        0
    );
    const fechaInicio = new Date(p.fecha_inicio + "T00:00:00");
    const fechaTermino = obtenerFechaPago(
        Number(p.numero_pagos) || 0,
        {
            fechaInicio: fechaInicio,
            periodicidad: p.periodicidad,
            pagos: pagos,
        }
    );

    return {
        cliente: p.cliente || "Cliente",
        monto: Number(p.monto) || 0,
        total: total,
        numeroPagos: Number(p.numero_pagos) || 0,
        pago: p.numero_pagos ? total / p.numero_pagos : 0,
        periodicidad: p.periodicidad,
        fechaInicio: fechaInicio,
        fechaTermino: fechaTermino,
        pagos: pagos,
        totalPagado: totalPagado,
        saldo: Math.max(total - totalPagado, 0),
    };
}

function pagosPagadosSet() {

    return new Set(
        (pagosExistentes || []).map(
            (pago) => Number(pago.numero_pago)
        )
    );
}

function formatoFechaPDF(fecha) {

    if (!fecha) return "";

    const fechaObj = new Date(fecha);

    return fechaObj.toLocaleDateString(
        "es-MX"
    );

}

function verClienteColocado(boton) {

    const nombre = boton.closest("tr").cells[0].textContent.trim();
    const filaCliente = [...document.querySelectorAll("#tablaClientes tbody tr")]
        .find((fila) => fila.cells[1].textContent.trim() === nombre);

    if (filaCliente) {
        verCliente(filaCliente.querySelector(".btn-ver"));
    }
}

// ==========================================
// PDFs KREDITMX
// ==========================================

async function cargarLogoPDF() {

    const respuesta = await fetch("/img/logo-transparente.png");
    const blob = await respuesta.blob();

    return new Promise((resolve, reject) => {
        const lector = new FileReader();

        lector.onloadend = () => resolve(lector.result);
        lector.onerror = reject;
        lector.readAsDataURL(blob);
    });
}

async function prepararPDF(titulo, subtitulo) {

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
    });

    pdf.setFillColor(232, 241, 251);
    pdf.setDrawColor(201, 216, 232);
    pdf.roundedRect(12, 12, 186, 30, 5, 5, "FD");

    try {
        const logo = await cargarLogoPDF();
        pdf.addImage(logo, "PNG", 18, 20, 48, 11);
    } catch (error) {
        pdf.setTextColor(16, 42, 67);
        pdf.setFontSize(16);
        pdf.setFont("helvetica", "bold");
        pdf.text("Kreditmx", 18, 29);
    }

    pdf.setTextColor(16, 42, 67);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.text(titulo, 76, 26);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(subtitulo, 76, 33);
    pdf.setTextColor(16, 42, 67);

    return pdf;
}

function tarjetaPDF(pdf, x, y, ancho, etiqueta, valor, destacada = false) {

    pdf.setFillColor(
        destacada ? 232 : 247,
        destacada ? 241 : 251,
        destacada ? 251 : 255
    );
    pdf.setDrawColor(201, 216, 232);
    pdf.roundedRect(x, y, ancho, 25, 4, 4, "FD");
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(98, 125, 152);
    pdf.text(etiqueta, x + 7, y + 9);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(13);
    pdf.setTextColor(16, 42, 67);
    pdf.text(String(valor), x + 7, y + 19);
}

function tituloPDF(pdf, texto, y) {

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(29, 78, 137);
    pdf.text(texto, 15, y);
    pdf.setDrawColor(201, 216, 232);
    pdf.line(15, y + 3, 195, y + 3);
}

async function generarReciboPDF() {

    const p = obtenerDatosPrestamoPDF();

    if (!p) {
        alert("Selecciona un préstamo en el módulo Registrar pagos.");
        return;
    }

    const pagados = pagosPagadosSet();
    const pdf = await prepararPDF(
        "RECIBO DE PRÉSTAMO",
        "Resumen de condiciones y calendario de pagos"
    );

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text(p.cliente || "Cliente", 15, 56);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(98, 125, 152);
    pdf.text(`Inicio: ${formatoFecha(p.fechaInicio)}   |   Término: ${formatoFecha(p.fechaTermino)}`, 15, 63);
    pdf.setTextColor(16, 42, 67);

    tarjetaPDF(pdf, 15, 73, 42, "SALDO RESTANTE", formatoDinero(p.saldo), true);
    tarjetaPDF(pdf, 61, 73, 42, "TOTAL A PAGAR", formatoDinero(p.total));
    tarjetaPDF(pdf, 107, 73, 42, "PAGO POR PERIODO", formatoDinero(p.pago));
    tarjetaPDF(pdf, 153, 73, 42, "NÚMERO DE PAGOS", p.numeroPagos);

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.setTextColor(29, 78, 137);
    pdf.text(`TOTAL PAGADO: ${dinero(p.totalPagado)}`, 15, 106);
    pdf.text(`SALDO PENDIENTE: ${dinero(p.saldo)}`, 105, 106);
    pdf.setTextColor(16, 42, 67);

    tituloPDF(pdf, "CALENDARIO DE PAGOS", 116);
    pdf.setFillColor(232, 241, 251);
    pdf.roundedRect(15, 122, 180, 9, 2, 2, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.text("PAGO", 22, 128);
    pdf.text("FECHA", 62, 128);
    pdf.text("IMPORTE", 125, 128);
    pdf.text("ESTADO", 163, 128);

    let y = 138;

    for (let i = 1; i <= p.numeroPagos; i++) {
        if (y > 275) {
            pdf.addPage();
            y = 22;
        }

        const pagado = pagados.has(i);
        const fechaPago = obtenerFechaPago(i, p);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(16, 42, 67);
        pdf.text(String(i), 22, y);
        pdf.text(formatoFecha(fechaPago), 62, y);
        pdf.text(formatoDinero(p.pago), 125, y);
        pdf.setTextColor(pagado ? 21 : 29, pagado ? 128 : 78, pagado ? 61 : 137);
        pdf.text(pagado ? "PAGADO" : "PENDIENTE", 163, y);
        pdf.setDrawColor(225, 232, 239);
        pdf.line(15, y + 4, 195, y + 4);
        y += 9;
    }

    pdf.setFontSize(8);
    pdf.setTextColor(98, 125, 152);
    pdf.text("Documento generado por Kreditmx", 15, 287);
    pdf.save(`kreditmx-prestamo-${(p.cliente || "cliente").replace(/\s+/g, "-")}.pdf`);
}

async function generarReciboPagoPDF() {

    const p = obtenerDatosPrestamoPDF();

    if (!p) {
        alert("Selecciona un préstamo en el módulo Registrar pagos.");
        return;
    }

    if (!p.pagos.length) {
        alert("Registra al menos un pago para generar el estado de cuenta.");
        return;
    }

    const cliente = p.cliente;
    const totalPrestamo = p.total;
    const totalPagado = p.totalPagado;
    const saldoActual = p.saldo;
    const ultimoPago = p.pagos[p.pagos.length - 1];
    const pdf = await prepararPDF(
        "ESTADO DE CUENTA",
        "Resumen claro de pagos y saldo actual"
    );

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.text(cliente, 15, 56);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    pdf.setTextColor(98, 125, 152);
    pdf.text(`Corte: ${formatoFechaPDF(new Date())}   |   Pago más reciente: #${ultimoPago.numero_pago}`, 15, 63);
    pdf.setTextColor(16, 42, 67);

    tarjetaPDF(pdf, 15, 73, 55, "TOTAL DEL PRÉSTAMO", dinero(totalPrestamo));
    tarjetaPDF(pdf, 75, 73, 55, "TOTAL PAGADO", dinero(totalPagado), true);
    tarjetaPDF(pdf, 135, 73, 60, "SALDO ACTUAL", dinero(saldoActual), true);

    tituloPDF(pdf, "ÚLTIMO PAGO", 116);
    tarjetaPDF(pdf, 15, 123, 55, "PAGO", dinero(ultimoPago.monto));
    tarjetaPDF(pdf, 75, 123, 55, "FECHA", formatoFechaPDF(ultimoPago.fecha_pago));
    tarjetaPDF(pdf, 135, 123, 60, "SALDO DESPUÉS", dinero(ultimoPago.nuevo_saldo));

    tituloPDF(pdf, "HISTORIAL", 166);
    pdf.setFillColor(232, 241, 251);
    pdf.roundedRect(15, 172, 180, 9, 2, 2, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.text("PAGO", 22, 178);
    pdf.text("FECHA", 58, 178);
    pdf.text("IMPORTE", 100, 178);
    pdf.text("SALDO", 143, 178);
    pdf.text("ESTADO", 168, 178);

    let y = 188;

    p.pagos.forEach((pago) => {
        if (y > 275) {
            pdf.addPage();
            y = 22;
        }

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(16, 42, 67);
        pdf.text(String(pago.numero_pago), 22, y);
        pdf.text(formatoFechaPDF(pago.fecha_pago), 58, y);
        pdf.text(dinero(pago.monto), 100, y);
        pdf.text(dinero(pago.nuevo_saldo), 143, y);
        pdf.setTextColor(21, 128, 61);
        pdf.text("PAGADO", 168, y);
        pdf.setDrawColor(225, 232, 239);
        pdf.line(15, y + 4, 195, y + 4);
        y += 9;
    });

    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(29, 78, 137);
    pdf.text(`SALDO PENDIENTE: ${dinero(saldoActual)}`, 15, Math.min(y + 12, 280));
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(98, 125, 152);
    pdf.text("Documento generado por Kreditmx", 15, 287);
    pdf.save(`kreditmx-estado-cuenta-${cliente.replace(/\s+/g, "-")}.pdf`);
}

function renderizarClientes(clientes, clientesConPrestamo = new Set()) {

    const tabla = document.getElementById("clientesRegistrados");

    if (!tabla) {
        return;
    }

    if (!clientes.length) {
        tabla.innerHTML = `<tr><td colspan="7">No hay clientes registrados.</td></tr>`;
        return;
    }

    tabla.innerHTML = clientes.map((cliente) => {
        const estadoClase = cliente.estado.toLowerCase().replace("_", "");
        const estadoTexto = cliente.estado === "EN_REVISION"
            ? "En revisión"
            : cliente.estado.toLowerCase().replace(/^./, (letra) => letra.toUpperCase());
        const parametros = new URLSearchParams({
            id: cliente.id,
            nombre: cliente.nombre,
            telefono: cliente.telefono,
            banco: cliente.banco,
        });

        // Un cliente con préstamo vigente no se puede eliminar.
        const tienePrestamo = clientesConPrestamo.has(cliente.id);
        const botonEliminar = tienePrestamo
            ? `<button type="button" class="btn-tabla btn-eliminar" disabled title="No se puede eliminar: el cliente tiene un préstamo vigente.">Eliminar</button>`
            : `<button type="button" class="btn-tabla btn-eliminar" onclick="eliminarCliente(this)">Eliminar</button>`;

        return `
            <tr data-id="${cliente.id}" data-correo="${cliente.correo || ""}" data-cuenta="${cliente.cuenta || ""}">
                <td data-label="ID">#${String(cliente.id).padStart(3, "0")}</td>
                <td data-label="Cliente">${cliente.nombre}</td>
                <td data-label="Teléfono">${cliente.telefono}</td>
                <td data-label="Banco">${cliente.banco}</td>
                <td data-label="Estado"><span class="estado ${estadoClase}">${estadoTexto}</span></td>
                <td data-label="Fecha">${new Date(cliente.creado_en).toLocaleDateString("es-MX")}</td>
                <td data-label="Acciones">
                    <a class="btn-tabla btn-ver" href="/cliente?${parametros}">Ver</a>
                    <button type="button" class="btn-tabla btn-editar" onclick="editarCliente(this)">Modificar</button>
                    ${botonEliminar}
                </td>
            </tr>
        `;
    }).join("");
}// ==========================================
// FONDO DE INVERSION
// ==========================================

const dineroFondo = (valor) => formatoDinero(valor);

function actualizarResumenCapital(fondo) {
    const totalInvertido = Number(fondo.total_invertido) || 0;
    const disponible = Number(fondo.fondo_disponible) || 0;
    const porcentajeDisponible = totalInvertido > 0
        ? Math.max(0, Math.round((disponible / totalInvertido) * 100))
        : 0;
    const porcentajeTexto = `${porcentajeDisponible}%`;

    const monto = document.getElementById("fondoDisponibleResumen");
    const porcentaje = document.getElementById("fondoDisponiblePorcentaje");
    const orbita = document.getElementById("fondoDisponibleOrbita");
    const detalle = document.getElementById("fondoResumenDetalle");
    if (monto) monto.textContent = formatoDinero(disponible);
    if (porcentaje) porcentaje.textContent = porcentajeTexto;
    if (orbita) orbita.textContent = porcentajeTexto;
    if (detalle) {
        detalle.textContent = totalInvertido > 0
            ? "del fondo está listo para nuevos créditos."
            : "Agrega capital al fondo para comenzar a colocar créditos.";
    }
}

async function cargarCapitalDisponible() {
    try {
        const respuesta = await fetch("/api/fondo");
        if (!respuesta.ok) {
            return;
        }
        actualizarResumenCapital(await respuesta.json());
    } catch (error) {
        console.warn("No se pudo cargar el capital disponible.", error);
    }
}

async function cargarFondo() {

    try {
        const respuesta = await fetch("/api/fondo");

        if (!respuesta.ok) {
            return;
        }

        const fondo = await respuesta.json();

        actualizarResumenCapital(fondo);

        document.getElementById("fondoTotalInvertido").textContent = dineroFondo(fondo.total_invertido);
        document.getElementById("fondoPrestado").textContent = dineroFondo(fondo.prestado);
        document.getElementById("fondoDisponible").textContent = dineroFondo(fondo.fondo_disponible);
        document.getElementById("fondoInversionista").textContent = dineroFondo(fondo.para_inversionista);
        document.getElementById("fondoAdmin").textContent = dineroFondo(fondo.para_admin);

        const inversionistaDisponible = document.getElementById("fondoInversionistaDisponible");
        if (inversionistaDisponible) {
            inversionistaDisponible.textContent = dineroFondo(fondo.ganancia_inversionista_disponible || 0);
        }

        const btnGananciaInversionista = document.getElementById("btnRetirarGananciaInversionista");
        if (btnGananciaInversionista) {
            btnGananciaInversionista.disabled = !(fondo.ganancia_inversionista_disponible > 0);
        }

        const adminDisponible = document.getElementById("fondoAdminDisponible");
        if (adminDisponible) {
            adminDisponible.textContent = dineroFondo(fondo.ganancia_admin_disponible || 0);
        }

        const btnGanancia = document.getElementById("btnRetirarGanancia");
        if (btnGanancia) {
            btnGanancia.disabled = !(fondo.ganancia_admin_disponible > 0);
        }

        await cargarInversiones();

    } catch (error) {
        console.warn("No se pudo cargar el fondo de inversión.", error);
    }

}

async function cargarInversiones() {

    try {
        const respuesta = await fetch("/api/inversiones");

        if (!respuesta.ok) {
            return;
        }

        const inversiones = await respuesta.json();
        const tabla = document.querySelector("#tablaInversiones tbody");

        tabla.innerHTML = inversiones.length
            ? inversiones.map((inversion) => `
                <tr data-id="${inversion.id}">
                    <td data-label="Inversionista">${inversion.inversionista}</td>
                    <td data-label="Monto">${dinero(inversion.monto)}</td>
                    <td data-label="Fecha">${new Date(inversion.creado_en).toLocaleDateString("es-MX")}</td>
                    <td data-label="Acción">
                        <button type="button" class="btn-tabla btn-editar" onclick="editarInversion(${inversion.id}, '${String(inversion.inversionista).replace(/'/g, "")}', ${inversion.monto})">Modificar</button>
                        <button type="button" class="btn-tabla btn-eliminar" onclick="eliminarInversion(this, ${inversion.id})">Eliminar</button>
                    </td>
                </tr>
            `).join("")
            : `<tr><td colspan="4">No hay inversiones registradas.</td></tr>`;

        await cargarRetiros();

    } catch (error) {
        console.warn("No se pudieron cargar las inversiones.", error);
    }

}

async function cargarRetiros() {

    try {
        const respuesta = await fetch("/api/inversiones/retiros");

        if (!respuesta.ok) {
            return;
        }

        const retiros = await respuesta.json();
        const tabla = document.querySelector("#tablaRetiros tbody");

        if (!tabla) {
            return;
        }

        tabla.innerHTML = retiros.length
            ? retiros.map((retiro) => `
                <tr>
                    <td data-label="Inversionista">${retiro.inversionista}</td>
                    <td data-label="Monto">${dinero(retiro.monto)}</td>
                    <td data-label="Fecha">${new Date(retiro.creado_en).toLocaleDateString("es-MX")}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="3">No hay retiros registrados.</td></tr>`;

    } catch (error) {
        console.warn("No se pudieron cargar los retiros.", error);
    }

}

async function registrarInversion() {

    const monto = parseFloat(document.getElementById("inversionMonto").value);
    const inversionista = document.getElementById("inversionistaNombre").value.trim() || "Inversionista";
    const id = document.getElementById("inversionId").value;
    const mensaje = document.getElementById("mensajeFondo");

    if (!monto || monto <= 0) {
        mensaje.textContent = "Ingresa un monto de inversión válido.";
        mensaje.style.color = "#b91c1c";
        return;
    }

    // Si hay una inversión seleccionada se modifica; de lo contrario se agrega.
    const url = id ? `/api/inversiones/${id}` : "/api/inversiones";
    const metodo = id ? "PUT" : "POST";

    try {
        const respuesta = await fetch(url, {
            method: metodo,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ monto, inversionista }),
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo registrar la inversión.");
        }

        document.getElementById("inversionMonto").value = "";
        cancelarEdicionInversion();
        mensaje.textContent = id
            ? "Inversión modificada correctamente."
            : "Inversión registrada correctamente.";
        mensaje.style.color = "#15803d";
        window.KreditmxNotifications?.toast(id
            ? "Inversión modificada correctamente."
            : "Inversión registrada correctamente.", "success");
        cargarFondo();

    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.style.color = "#b91c1c";
    }

}

function editarInversion(id, inversionista, monto) {

    document.getElementById("inversionId").value = id;
    document.getElementById("inversionistaNombre").value = inversionista;
    document.getElementById("inversionMonto").value = monto;

    const boton = document.getElementById("btnRegistrarInversion");
    boton.textContent = "Guardar cambios";

    document.getElementById("btnCancelarEdicionInversion").classList.remove("oculto");
    document.getElementById("inversionistaNombre").focus();
}

function cancelarEdicionInversion() {

    document.getElementById("inversionId").value = "";
    document.getElementById("inversionMonto").value = "";

    const boton = document.getElementById("btnRegistrarInversion");
    boton.textContent = "Registrar inversión";

    document.getElementById("btnCancelarEdicionInversion").classList.add("oculto");
}

async function eliminarInversion(boton, id) {

    const confirmado = await confirmarAccion("¿Eliminar esta inversión del fondo?");
    if (!confirmado) {
        return;
    }

    const mensaje = document.getElementById("mensajeFondo");

    try {
        const respuesta = await fetch(`/api/inversiones/${id}`, { method: "DELETE" });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo eliminar la inversión.");
        }

        mensaje.textContent = "Inversión eliminada correctamente.";
        mensaje.style.color = "#15803d";
        window.KreditmxNotifications?.toast("Inversión eliminada correctamente.", "success");
        cancelarEdicionInversion();
        cargarFondo();

    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.style.color = "#b91c1c";
    }
}

async function retirarInversion() {

    const monto = parseFloat(document.getElementById("retiroMonto").value);
    const inversionista = document.getElementById("retiroInversionista").value.trim() || "Inversionista";
    const mensaje = document.getElementById("mensajeFondo");

    if (!monto || monto <= 0) {
        mensaje.textContent = "Ingresa un monto de retiro válido.";
        mensaje.style.color = "#b91c1c";
        return;
    }

    try {
        const respuesta = await fetch("/api/inversiones/retiros", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ monto, inversionista }),
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo registrar el retiro.");
        }

        document.getElementById("retiroMonto").value = "";
        mensaje.textContent = "Retiro registrado correctamente.";
        mensaje.style.color = "#15803d";
        window.KreditmxNotifications?.toast("Retiro registrado correctamente.", "success");
        cargarFondo();

    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.style.color = "#b91c1c";
    }
}

async function retirarGananciaInversionista() {

    const confirmado = await confirmarAccion("¿Retirar toda la ganancia acumulada del inversionista? Quedará registrada como retiro.");
    if (!confirmado) {
        return;
    }

    const mensaje = document.getElementById("mensajeFondo");
    const boton = document.getElementById("btnRetirarGananciaInversionista");

    if (boton) {
        boton.disabled = true;
        boton.textContent = "Retirando...";
    }

    try {
        const respuesta = await fetch("/api/inversionista/retiro-ganancia", { method: "POST" });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo registrar el retiro.");
        }

        if (mensaje) {
            mensaje.textContent = `Ganancia del inversionista retirada: ${dineroFondo(resultado.monto_retirado)}`;
            mensaje.style.color = "#15803d";
        }
        window.KreditmxNotifications?.toast(`Ganancia del inversionista retirada: ${dineroFondo(resultado.monto_retirado)}`, "success");
        cargarFondo();
    } catch (error) {
        if (mensaje) {
            mensaje.textContent = error.message;
            mensaje.style.color = "#b91c1c";
        }
    } finally {
        if (boton) {
            boton.textContent = "Retirar ganancia";
        }
    }
}

async function retirarGananciaAdmin() {

    const confirmado = await confirmarAccion("¿Retirar toda tu ganancia del admin acumulada? Quedará registrada como retiro.");
    if (!confirmado) {
        return;
    }

    const mensaje = document.getElementById("mensajeFondo");
    const boton = document.getElementById("btnRetirarGanancia");

    if (boton) {
        boton.disabled = true;
        boton.textContent = "Retirando...";
    }

    try {
        const respuesta = await fetch("/api/admin/retiro-ganancia", { method: "POST" });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo registrar el retiro.");
        }

        if (mensaje) {
            mensaje.textContent = `Ganancia retirada: ${dineroFondo(resultado.monto_retirado)}`;
            mensaje.style.color = "#15803d";
        }
        window.KreditmxNotifications?.toast(`Ganancia retirada: ${dineroFondo(resultado.monto_retirado)}`, "success");
        cargarFondo();
    } catch (error) {
        if (mensaje) {
            mensaje.textContent = error.message;
            mensaje.style.color = "#b91c1c";
        }
    } finally {
        if (boton) {
            boton.textContent = "Retirar ganancia";
        }
    }
}

async function cargarSaludoUsuario() {

    try {
        const respuesta = await fetch("/api/usuarios/me");

        if (!respuesta.ok) {
            return;
        }

        const datos = await respuesta.json();
        const saludo = document.getElementById("saludoUsuario");

        if (saludo) {
            // Solo el primer nombre.
            const nombreCompleto = datos.nombre_completo || datos.usuario;
            const nombre = nombreCompleto.trim().split("\s")[0];
            saludo.textContent = `👋 Bienvenido, ${nombre}`;

            // El saludo desaparece después de 5 segundos.
            setTimeout(() => {
                saludo.textContent = "";
            }, 5000);
        }
    } catch (error) {
        console.warn("No se pudo cargar el usuario.", error);
    }
}

document.addEventListener("DOMContentLoaded", cargarSaludoUsuario);

// ==========================================
// CANCELAR PRÉSTAMO (MÓDULO NUEVO PRÉSTAMO)
// ==========================================

let prestamoCancelarSeleccionado = null;
let prestamoEditandoId = null; // id del préstamo en edición (null = modo nuevo préstamo)

function renderizarPrestamosCancelar(prestamos) {

    const tabla = document.getElementById("prestamosActivosCancelar");
    const boton = document.getElementById("btnCancelarPrestamo");

    if (!tabla) {
        return;
    }

    if (!prestamos || !prestamos.length) {
        tabla.innerHTML = `<tr><td colspan="4">No hay préstamos activos.</td></tr>`;
        prestamoCancelarSeleccionado = null;
        if (boton) boton.disabled = true;
        return;
    }

    tabla.innerHTML = prestamos.map((prestamo) => `
        <tr data-id="${prestamo.id}">
            <td data-label="Cliente">${prestamo.nombre}</td>
            <td data-label="Préstamo">#${String(prestamo.id).padStart(3, "0")}</td>
            <td data-label="Saldo">${formatoDinero(prestamo.saldo)}</td>
            <td data-label="Acciones">
                <button type="button" class="btn-tabla btn-editar" onclick="editarPrestamo(this, ${prestamo.id})">Editar</button>
                <button type="button" class="btn-tabla btn-eliminar" onclick="seleccionarPrestamoCancelar(this, ${prestamo.id})">Cancelar</button>
            </td>
        </tr>
    `).join("");
}

function seleccionarPrestamoCancelar(boton, id) {

    document.querySelectorAll("#prestamosActivosCancelar tr").forEach((fila) => {
        fila.classList.remove("fila-seleccionada");
    });

    const fila = boton.closest("tr");
    if (fila) {
        fila.classList.add("fila-seleccionada");
    }

    prestamoCancelarSeleccionado = id;

    const btnCancelar = document.getElementById("btnCancelarPrestamo");
    if (btnCancelar) {
        btnCancelar.disabled = false;
    }
}

async function cancelarPrestamo() {

    const mensaje = document.getElementById("resumenPrestamo") || null;

    if (!prestamoCancelarSeleccionado) {
        alert("Selecciona un préstamo activo de la tabla para cancelarlo.");
        return;
    }

    const confirmado = await confirmarAccion("¿Cancelar este préstamo? El historial de pagos se conserva.");
    if (!confirmado) {
        return;
    }

    const boton = document.getElementById("btnCancelarPrestamo");
    if (boton) {
        boton.disabled = true;
        boton.textContent = "Cancelando...";
    }

    try {
        const respuesta = await fetch(`/api/prestamos/${prestamoCancelarSeleccionado}/cancelar`, {
            method: "POST",
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo cancelar el préstamo.");
        }

        prestamoCancelarSeleccionado = null;
        alert("Préstamo cancelado correctamente.");
        await cargarDatosMariaDB();
        await cargarPrestamosPago();
    } catch (error) {
        alert(error.message);
    } finally {
        if (boton) {
            boton.disabled = true;
            boton.textContent = "Cancelar préstamo";
        }
    }
}

// ==========================================
// EDITAR PRÉSTAMO ACTIVO
// ==========================================

async function editarPrestamo(boton, id) {

    try {
        const respuesta = await fetch(`/api/prestamos/${id}`);
        const prestamo = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(prestamo.error || "No se pudo cargar el préstamo.");
        }

        if (prestamo.estado !== "ACTIVO") {
            alert("Solo se pueden editar préstamos activos.");
            return;
        }

        prestamoEditandoId = id;

        // Cargar los datos en el formulario de nuevo préstamo.
        document.getElementById("clientePrestamo").value = String(prestamo.cliente_id);
        document.getElementById("montoPrestamo").value = prestamo.monto;
        document.getElementById("porcentaje").value = prestamo.porcentaje;
        document.getElementById("periodicidad").value = prestamo.periodicidad;
        document.getElementById("numeroPagos").value = prestamo.numero_pagos;
        document.getElementById("fechaInicio").value = prestamo.fecha_inicio;

        // Mostrar el resumen recalculado con los datos cargados.
        calcularResumenEdicion(prestamo);

        document.getElementById("resultadoPrestamo").classList.remove("oculto");

        // Cambiar el botón principal a modo edición.
        const btnGenerar = document.getElementById("btnGenerarPrestamo");
        btnGenerar.textContent = "Editar préstamo (actualizar datos arriba)";
        btnGenerar.disabled = true;

        // Mostrar el botón de guardar cambios.
        const btnGuardar = document.getElementById("btnGuardarEdicionPrestamo");
        if (btnGuardar) btnGuardar.classList.remove("oculto");

        // Resaltar la fila en edición.
        document.querySelectorAll("#prestamosActivosCancelar tr").forEach((fila) => {
            fila.classList.toggle("fila-seleccionada", fila.dataset.id === String(id));
        });

        // Desplazar hacia el formulario.
        document.getElementById("clientePrestamo").scrollIntoView({ behavior: "smooth" });

    } catch (error) {
        alert(error.message);
    }
}

function calcularResumenEdicion(prestamo) {

    const monto = prestamo.monto;
    const porcentaje = prestamo.porcentaje;
    const numeroPagos = prestamo.numero_pagos;
    const periodicidad = prestamo.periodicidad;

    const incremento = (porcentaje / 100) * numeroPagos / 2 * monto;
    const total = monto + incremento;
    const pagoPorPeriodo = total / numeroPagos;

    const fechaInicio = new Date(prestamo.fecha_inicio + "T00:00:00");
    const fechaTermino = obtenerFechaPago(
        numeroPagos,
        {
            fechaInicio: fechaInicio,
            periodicidad: periodicidad,
        }
    );

    document.getElementById("resumenMonto").textContent = formatoDinero(monto);
    document.getElementById("resumenInteres").textContent = formatoDinero(incremento);
    document.getElementById("resumenTotal").textContent = formatoDinero(total);
    document.getElementById("resumenPagos").textContent = numeroPagos;
    document.getElementById("resumenPeriodo").textContent = formatoDinero(pagoPorPeriodo);
    document.getElementById("resumenPeriodicidad").textContent =
        periodicidad === "quincenal" ? "Quincenal" : "Mensual";
    document.getElementById("resumenInicio").textContent = formatoFecha(fechaInicio);
    document.getElementById("resumenTermino").textContent = formatoFecha(fechaTermino);

    generarCalendarioPagos(fechaInicio, numeroPagos, periodicidad, pagoPorPeriodo);
}

function cancelarEdicionPrestamo() {

    prestamoEditandoId = null;

    const btnGenerar = document.getElementById("btnGenerarPrestamo");
    btnGenerar.textContent = "Generar préstamo";
    btnGenerar.disabled = false;

    const btnGuardar = document.getElementById("btnGuardarEdicionPrestamo");
    if (btnGuardar) btnGuardar.classList.add("oculto");

    document.querySelectorAll("#prestamosActivosCancelar tr").forEach((fila) => {
        fila.classList.remove("fila-seleccionada");
    });
}

async function guardarEdicionPrestamo() {

    if (!prestamoEditandoId) {
        alert("Selecciona un préstamo activo de la tabla para editarlo.");
        return;
    }

    const monto = parseFloat(document.getElementById("montoPrestamo").value);
    const porcentaje = parseFloat(document.getElementById("porcentaje").value);
    const periodicidad = document.getElementById("periodicidad").value;
    const numeroPagos = parseInt(document.getElementById("numeroPagos").value);
    const fechaInicioValor = document.getElementById("fechaInicio").value;

    if (!monto || monto <= 0) {
        alert("Ingresa un monto válido.");
        return;
    }
    if (isNaN(porcentaje) || porcentaje < 0) {
        alert("Ingresa un porcentaje válido.");
        return;
    }
    if (!numeroPagos || numeroPagos < 1) {
        alert("Ingresa un número válido de pagos.");
        return;
    }
    if (!fechaInicioValor) {
        alert("Selecciona la fecha de inicio.");
        return;
    }

    const boton = document.getElementById("btnGuardarEdicionPrestamo");
    boton.disabled = true;
    boton.textContent = "Guardando...";

    try {
        const respuesta = await fetch(`/api/prestamos/${prestamoEditandoId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                monto: monto,
                porcentaje: porcentaje,
                periodicidad: periodicidad,
                numero_pagos: numeroPagos,
                fecha_inicio: fechaInicioValor,
            }),
        });
        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(resultado.error || "No se pudo actualizar el préstamo.");
        }

        alert(
            `Préstamo actualizado correctamente.\n` +
            `Nuevo total: ${formatoDinero(resultado.total)}\n` +
            `Pago por periodo: ${formatoDinero(resultado.pago_por_periodo)}`
        );

        cancelarEdicionPrestamo();
        await cargarDatosMariaDB();
        await cargarPrestamosPago();
    } catch (error) {
        alert(error.message);
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.textContent = "Guardar cambios";
        }
    }
}

// ------------------------------------------------------------
// GENERAR PDF DEL CALENDARIO DE PAGOS
// ------------------------------------------------------------
function generarCalendarioPDF() {
    const cuerpo = document.getElementById("tablaPagos");
    if (!cuerpo) {
        alert("No hay calendario de pagos para exportar.");
        return;
    }
    const filas = Array.from(cuerpo.querySelectorAll("tr"));
    if (filas.length === 0) {
        alert("El calendario est\u00e1 vac\u00edo. Calcula un pr\u00e9stamo antes de exportar.");
        return;
    }

    // Recolectar los datos del calendario (Pago, Fecha, Importe).
    const pagos = [];
    for (const fila of filas) {
        const celdas = Array.from(fila.querySelectorAll("td"));
        if (celdas.length >= 3) {
            pagos.push({
                pago: celdas[0].textContent.trim(),
                fecha: celdas[1].textContent.trim(),
                importe: celdas[2].textContent.trim(),
            });
        }
    }
    if (pagos.length === 0) {
        alert("El calendario est\u00e1 vac\u00edo. Calcula un pr\u00e9stamo antes de exportar.");
        return;
    }

    // Datos generales del pr\u00e9stamo desde el formulario (si existen).
    const montoInput = document.getElementById("montoPrestamo");
    const porcentajeInput = document.getElementById("porcentajePrestamo");
    const periodicidadInput = document.getElementById("periodicidadPrestamo");
    const resumenMonto = document.getElementById("resumenMonto");
    const resumenTermino = document.getElementById("resumenTermino");

    const { jsPDF } = window.jspdf;
    const documento = new jsPDF();

    documento.setFontSize(18);
    documento.text("Calendario de pagos", 14, 22);

    documento.setFontSize(11);
    documento.setFont(documento.getFont().fontName, documento.getFont().fontStyle, "bold");
    let y = 38;
    if (montoInput) {
        documento.text(`Monto: ${documento.getInput(montoInput)}`, 14, y);
        y += 7;
    }
    if (porcentajeInput) {
        documento.text(`Inter\u00e9s: ${documento.getInput(porcentajeInput)}`, 14, y);
        y += 7;
    }
    if (periodicidadInput) {
        documento.text(`Periodicidad: ${documento.getInput(periodicidadInput)}`, 14, y);
        y += 7;
    }
    documento.setFont(documento.getFont().fontName, documento.getFont().fontStyle, "normal");

    // Encabezado de tabla
    documento.setFillColor(40, 40, 40);
    documento.rect(14, y, 182, 8, "F");
    documento.setTextColor(255, 255, 255);
    documento.setFontSize(10);
    documento.text("Pago", 18, y + 6);
    documento.text("Fecha", 60, y + 6);
    documento.text("Importe", 120, y + 6);
    documento.setTextColor(0, 0, 0);

    y += 12;
    documento.setFontSize(9);

    for (const pago of pagos) {
        documento.text(pago.pago, 18, y);
        documento.text(pago.fecha, 60, y);
        documento.text(pago.importe, 120, y);
        documento.setDrawColor(200, 200, 200);
        documento.line(14, y + 3, 196, y + 3);
        y += 7;

        if (y > 270) {
            documento.addPage();
            y = 20;
        }
    }

    // Pie con datos generales.
    if (resumenMonto) {
        documento.setFontSize(11);
        documento.text(`Total: ${resumenMonto}`, 14, y + 5);
    }
    if (resumenTermino) {
        documento.text(`Fecha de t\u00e9rmino: ${resumenTermino}`, 14, y + 12);
    }

    documento.save("calendario-pagos.pdf");
}
