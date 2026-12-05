const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const adminHtml = fs.readFileSync(
    path.join(__dirname, "..", "templates", "admin.html"),
    "utf8"
);
const adminJs = fs.readFileSync(
    path.join(__dirname, "..", "js", "admin.js"),
    "utf8"
);

test("payment settings explain the automatic interest-first allocation", () => {
    assert.match(adminHtml, /data-payment-allocation-policy/);
    assert.match(adminHtml, /intereses pendientes[\s\S]*mitades iguales/i);
    assert.match(adminHtml, /remanente[\s\S]*fondo de inversión/i);
    assert.doesNotMatch(adminHtml, /id="porcentaje(?:Inversionista|Fondo|Admin)"/);
    assert.doesNotMatch(adminJs, /getElementById\("porcentaje(?:Inversionista|Fondo|Admin)"\)/);
});
