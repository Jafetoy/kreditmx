const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const { aISOlocal } = require("../js/fechas-prestamo.js");

const adminSource = fs.readFileSync(
    path.join(__dirname, "..", "js", "admin.js"),
    "utf8"
);

function extract(startMarker, endMarker) {
    const inicio = adminSource.indexOf(startMarker);
    const fin = adminSource.indexOf(endMarker, inicio);
    assert.ok(inicio >= 0 && fin > inicio, `${startMarker} must exist in admin.js`);
    return adminSource.slice(inicio, fin);
}

const editarClienteSource = extract(
    "function editarCliente(boton)",
    "async function eliminarCliente(boton)"
);
const submitSource = extract(
    'const formularioCliente = document.getElementById("formularioCliente");',
    "// SISTEMA DE PRÉSTAMOS"
);

const plantilla = fs.readFileSync(
    path.join(__dirname, "..", "templates", "admin.html"),
    "utf8"
);

const cliente = {
    id: 42,
    nombre: "María López",
    nombres: "María",
    apellidos: "López",
    curp: "LOPM900101MDFPRR01",
    fecha_nacimiento: "1990-01-01",
    direccion: "Calle Uno 123",
    telefono: "5512345678",
    correo: "maria@example.com",
    banco: "BBVA",
    cuenta: "123456789012345678",
    ingreso_mensual: 18500.5,
    ocupacion: "Comerciante",
    estado: "EN_REVISION",
    creado_en: "2026-11-29T18:00:00+00:00",
};

const ids = [
    "clienteId",
    "nombreCliente",
    "nombresCliente",
    "apellidosCliente",
    "curpCliente",
    "fechaNacimientoCliente",
    "fechaRegistroCliente",
    "direccionCliente",
    "telefonoCliente",
    "correoCliente",
    "bancoCliente",
    "cuentaCliente",
    "ingresoMensualCliente",
    "ocupacionCliente",
];

function makeHarness(clientes = [cliente]) {
    const campos = Object.fromEntries(
        ids.map((id) => [id, { id, value: "", focus() {} }])
    );
    let guardar;
    const formulario = {
        addEventListener(evento, manejador) {
            assert.equal(evento, "submit");
            guardar = manejador;
        },
    };
    const fila = {
        dataset: { id: "42" },
        cells: ["#42", "María López", "5512345678", "BBVA"].map(
            (textContent) => ({ textContent })
        ),
        closest() {
            return fila;
        },
    };
    const observado = { alerts: [], fetch: null, modulo: null };
    const contexto = {
        document: {
            getElementById: (id) =>
                id === "formularioCliente" ? formulario : campos[id] || null,
        },
        clientesDisponibles: clientes,
        aISOlocal,
        mostrarModulo: (modulo) => {
            observado.modulo = modulo;
        },
        limpiarFormularioCliente: () => {
            observado.limpiado = true;
        },
        cargarDatosMariaDB: async () => {
            observado.recargado = true;
        },
        alert: (mensaje) => observado.alerts.push(mensaje),
        fetch: async (url, opciones) => {
            observado.fetch = { url, opciones, body: JSON.parse(opciones.body) };
            return { ok: true, json: async () => ({ success: true }) };
        },
    };
    vm.createContext(contexto);
    vm.runInContext(
        `${editarClienteSource}\n${submitSource}\nthis.editarCliente = editarCliente;`,
        contexto
    );
    return { campos, contexto, fila, observado, guardar: () => guardar };
}

test("editarCliente fills every editable text field from the cached client", () => {
    const h = makeHarness();
    h.contexto.editarCliente(h.fila);

    const esperado = {
        clienteId: "42",
        nombreCliente: "María López",
        nombresCliente: "María",
        apellidosCliente: "López",
        curpCliente: "LOPM900101MDFPRR01",
        fechaNacimientoCliente: "1990-01-01",
        fechaRegistroCliente: aISOlocal(cliente.creado_en),
        direccionCliente: "Calle Uno 123",
        telefonoCliente: "5512345678",
        correoCliente: "maria@example.com",
        bancoCliente: "BBVA",
        cuentaCliente: "123456789012345678",
        ingresoMensualCliente: "18500.5",
        ocupacionCliente: "Comerciante",
    };
    for (const [id, valor] of Object.entries(esperado)) {
        assert.equal(h.campos[id].value, valor, `${id} must be prefilled`);
    }
    assert.equal(h.observado.modulo, "clientes");
});

test("saving sends every editable field to the API", async () => {
    const h = makeHarness();
    h.contexto.editarCliente(h.fila);
    await h.guardar()({ preventDefault() {} });

    const { url, opciones, body } = h.observado.fetch;
    assert.equal(url, "/api/clientes/42");
    assert.equal(opciones.method, "PUT");
    assert.deepEqual(Object.keys(body).sort(), [
        "apellidos",
        "banco",
        "correo",
        "cuenta",
        "curp",
        "direccion",
        "fecha_nacimiento",
        "fecha_registro",
        "ingreso_mensual",
        "nombre",
        "nombres",
        "ocupacion",
        "telefono",
    ]);
    assert.equal(body.curp, "LOPM900101MDFPRR01");
    assert.equal(body.ingreso_mensual, "18500.5");
    assert.equal(body.ocupacion, "Comerciante");
    assert.equal(h.observado.limpiado, true);
    assert.equal(h.observado.recargado, true);
});

test("saving sends the edited registration date", async () => {
    const h = makeHarness();
    h.contexto.editarCliente(h.fila);
    h.campos.fechaRegistroCliente.value = "2026-11-22";

    await h.guardar()({ preventDefault() {} });

    assert.equal(h.observado.fetch.body.fecha_registro, "2026-11-22");
});

test("editarCliente still works from table cells when the cache is empty", () => {
    const h = makeHarness([]);
    h.contexto.editarCliente(h.fila);

    assert.equal(h.campos.nombreCliente.value, "María López");
    assert.equal(h.campos.telefonoCliente.value, "5512345678");
    assert.equal(h.campos.bancoCliente.value, "BBVA");
});

test("loading clients caches the list used by the edit form", () => {
    assert.ok(
        /clientesDisponibles\s*=\s*clientes/.test(adminSource),
        "cargarDatosMariaDB must cache the client list"
    );
});

test("the edit form contains a field for every editable client attribute", () => {
    const inicio = plantilla.indexOf('id="formularioCliente"');
    const fin = plantilla.indexOf("</form>", inicio);
    assert.ok(inicio >= 0 && fin > inicio, "client form must exist");
    const formulario = plantilla.slice(inicio, fin);
    for (const id of ids) {
        assert.ok(formulario.includes(`id="${id}"`), `${id} must be in the form`);
    }
});
