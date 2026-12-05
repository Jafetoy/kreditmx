const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const adminJs = fs.readFileSync(
    path.join(__dirname, "..", "js", "admin.js"),
    "utf8"
);
const adminHtml = fs.readFileSync(
    path.join(__dirname, "..", "templates", "admin.html"),
    "utf8"
);

test("payment history exposes an editable payment date", () => {
    assert.match(adminJs, /data-action="edit-payment-date"/);
    assert.match(adminJs, /type="date"/);
    assert.match(adminJs, /method:\s*"PATCH"/);
    assert.match(adminJs, /\/api\/prestamos\/\$\{[^}]+\}\/pagos\/\$\{[^}]+\}/);
    assert.match(adminHtml, /historialPagosDB/);
});

test("account statement calendar reads dates from the payment history", () => {
    assert.match(adminJs, /function obtenerDatosPrestamoPDF\(\)/);
    assert.match(adminJs, /pagos:\s*pagos/);
    assert.match(adminJs, /const fechaPago = obtenerFechaPago\(i, p\)/);
});
