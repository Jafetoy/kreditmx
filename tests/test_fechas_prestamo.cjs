const assert = require("node:assert/strict");
const test = require("node:test");

const fs = require("node:fs");
const path = require("node:path");

const { aISOlocal, fechaPagoQuincenal } = require("../js/fechas-prestamo.js");

const adminJs = fs.readFileSync(
    path.join(__dirname, "..", "js", "admin.js"),
    "utf8"
);
const adminHtml = fs.readFileSync(
    path.join(__dirname, "..", "templates", "admin.html"),
    "utf8"
);

function iso(fecha) {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, "0");
    const dia = String(fecha.getDate()).padStart(2, "0");
    return `${anio}-${mes}-${dia}`;
}

test("quincenal payments fall on the 15th and 30th of each month", () => {
    const inicio = new Date(2026, 11, 1);

    assert.equal(iso(fechaPagoQuincenal(inicio, 1)), "2026-12-15");
    assert.equal(iso(fechaPagoQuincenal(inicio, 2)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal(inicio, 3)), "2027-01-15");
    assert.equal(iso(fechaPagoQuincenal(inicio, 4)), "2027-01-30");
});

test("quincenal payments skip dates on or before the start date", () => {
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 15), 1)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 31), 1)), "2027-01-15");
});

test("quincenal payments skip the next payday when the start is within 3 days before it", () => {
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 12), 1)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 13), 1)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 14), 1)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 11), 1)), "2026-12-15");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 26), 1)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 27), 1)), "2027-01-15");
    assert.equal(iso(fechaPagoQuincenal(new Date(2026, 11, 29), 1)), "2027-01-15");
    assert.equal(iso(fechaPagoQuincenal(new Date(2027, 1, 25), 1)), "2027-03-15");
});

test("a registered first payment anchors the remaining quincenal schedule", () => {
    const inicio = new Date(2026, 10, 30);
    const primerPago = "2026-11-30";

    assert.equal(iso(fechaPagoQuincenal(inicio, 1, primerPago)), "2026-11-30");
    assert.equal(iso(fechaPagoQuincenal(inicio, 2, primerPago)), "2026-12-15");
    assert.equal(iso(fechaPagoQuincenal(inicio, 3, primerPago)), "2026-12-30");
});

test("the recorded first payment is passed into the database calendar", () => {
    assert.match(
        adminJs,
        /pagos:\s*pagosExistentes/,
        "the rendered calendar must receive recorded payment dates"
    );
    assert.match(
        adminJs,
        /prestamo\.pagos[\s\S]*numero_pago\) === 1/,
        "schedule calculation must find the registered first installment"
    );
});

test("quincenal payments clamp the 30th to the last day of short months", () => {
    assert.equal(iso(fechaPagoQuincenal(new Date(2027, 0, 1), 4)), "2027-02-28");
    assert.equal(iso(fechaPagoQuincenal(new Date(2028, 0, 1), 4)), "2028-02-29");
});

test("quincenal payments do not drift into other days of the month", () => {
    const inicio = new Date(2026, 11, 2);
    const fechas = [1, 2, 3, 4].map((numero) =>
        iso(fechaPagoQuincenal(inicio, numero))
    );

    assert.deepEqual(fechas, [
        "2026-12-15",
        "2026-12-30",
        "2027-01-15",
        "2027-01-30",
    ]);
});

test("quincenal payments accept date-only strings without shifting the day", () => {
    assert.equal(iso(fechaPagoQuincenal("2026-12-15", 1)), "2026-12-30");
    assert.equal(iso(fechaPagoQuincenal("2027-02-01", 2)), "2027-02-28");
});

test("the ISO helper uses the local day instead of UTC", () => {
    assert.equal(aISOlocal(new Date(2026, 11, 5, 23, 30)), "2026-12-05");
    assert.equal(aISOlocal(new Date(2026, 0, 1, 0, 15)), "2026-01-01");
});

test("the loan form defaults its start date to the local system date", () => {
    assert.match(
        adminJs,
        /campoFechaInicio\.value = aISOlocal\(new Date\(\)\)/,
        "admin.js must prefill #fechaInicio with today's local date"
    );
    assert.ok(
        adminHtml.indexOf("/js/fechas-prestamo.js") !== -1 &&
            adminHtml.indexOf("/js/fechas-prestamo.js") <
                adminHtml.indexOf("/js/admin.js"),
        "admin.html must load fechas-prestamo.js before admin.js"
    );
});
