const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const plantilla = fs.readFileSync(
    path.join(__dirname, "..", "templates", "registro.html"),
    "utf8"
);
const registro = fs.readFileSync(
    path.join(__dirname, "..", "js", "registro.js"),
    "utf8"
);

test("the registration form asks only for CLABE or account number", () => {
    assert.ok(!plantilla.includes('name="banco"'), "the bank select must be removed");
    assert.ok(
        plantilla.includes("CLABE interbancaria o número de cuenta"),
        "the account field must be labelled as CLABE or account number"
    );
    assert.ok(
        /id="cuenta"[^>]*maxlength="20"[^>]*minlength="10"/.test(plantilla),
        "the account field must accept 10 to 20 digits"
    );
});

test("registration JavaScript validates 10 to 20 digits", () => {
    assert.ok(
        /numero === 2 && \(cuenta\.value\.length < 10 \|\| cuenta\.value\.length > 20\)/.test(registro),
        "step 2 must reject fewer than 10 or more than 20 digits"
    );
    assert.ok(
        /replace\(\/\\D\/g, ""\)\.slice\(0, 20\)/.test(registro),
        "the input must keep at most 20 digits"
    );
});
