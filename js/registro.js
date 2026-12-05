const formulario = document.getElementById("formRegistro");
const telefono = document.getElementById("telefono");
const cuenta = document.getElementById("cuenta");
const curp = document.getElementById("curp");
const nombres = document.getElementById("nombre");
const apellidos = document.getElementById("apellidos");
const nombreCompleto = document.getElementById("nombreCompleto");

const fotoFrente = document.getElementById("fotoFrente");
const fotoReverso = document.getElementById("fotoReverso");
const comprobanteDomicilio = document.getElementById("comprobanteDomicilio");
const previewFrente = document.getElementById("previewFrente");
const previewReverso = document.getElementById("previewReverso");
const previewComprobante = document.getElementById("previewComprobante");

const mensajeCuenta = document.getElementById("mensajeCuenta");
const btnAnterior = document.getElementById("btnAnterior");
const btnContinuar = document.getElementById("btnContinuar");
const btnEnviar = document.getElementById("btnEnviar");
const mensajeExito = document.getElementById("mensajeExito");
const pasos = Array.from(document.querySelectorAll(".registro-paso"));
const indicadores = Array.from(document.querySelectorAll("[data-progress]"));

const parametros = new URLSearchParams(window.location.search);
const tokenOculto = document.querySelector('input[name="token"]');
const partesRuta = window.location.pathname.split("/").filter(Boolean);
const tokenRuta = partesRuta[0] === "registro" && partesRuta[1] ? partesRuta[1] : "";
const token = tokenOculto?.value || parametros.get("token") || tokenRuta;

let pasoActual = 1;
const TAMANO_MAXIMO = 5 * 1024 * 1024;
const urlsPreview = new Map();

function mostrarPaso(numero) {
    pasoActual = numero;

    pasos.forEach((paso) => {
        paso.hidden = Number(paso.dataset.step) !== numero;
    });

    indicadores.forEach((indicador) => {
        const paso = Number(indicador.dataset.progress);
        indicador.classList.toggle("activo", paso === numero);
        indicador.classList.toggle("completo", paso < numero);
    });

    btnAnterior.hidden = numero === 1;
    btnContinuar.hidden = numero === pasos.length;
    btnEnviar.hidden = numero !== pasos.length;
    document.querySelector(".registro-form-wrap")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function validarPaso(numero) {
    const paso = pasos.find((elemento) => Number(elemento.dataset.step) === numero);
    const campos = Array.from(paso.querySelectorAll("input, select, textarea"));

    for (const campo of campos) {
        if (!campo.checkValidity()) {
            campo.reportValidity();
            campo.focus();
            return false;
        }
    }

    if (numero === 1 && curp.value.length !== 18) {
        curp.setCustomValidity("La CURP debe contener exactamente 18 caracteres.");
        curp.reportValidity();
        curp.setCustomValidity("");
        return false;
    }

    if (numero === 2 && (cuenta.value.length < 10 || cuenta.value.length > 20)) {
        cuenta.setCustomValidity("La CLABE o el número de cuenta debe tener entre 10 y 20 dígitos.");
        cuenta.reportValidity();
        cuenta.setCustomValidity("");
        return false;
    }

    return true;
}

telefono.addEventListener("input", function () {
    this.value = this.value.replace(/\D/g, "").slice(0, 10);
});

cuenta.addEventListener("input", function () {
    this.value = this.value.replace(/\D/g, "").slice(0, 20);
    const valida = this.value.length >= 10;
    mensajeCuenta.textContent = valida
        ? "CLABE o número de cuenta válido."
        : "Ingresa 18 dígitos de CLABE o un número de cuenta de 10 a 20 dígitos.";
    mensajeCuenta.style.color = valida ? "#187448" : "";
});

curp.addEventListener("input", function () {
    this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 18);
});

function mostrarPreview(input, contenedor) {
    const archivo = input.files[0];
    const urlAnterior = urlsPreview.get(input);
    if (urlAnterior) {
        URL.revokeObjectURL(urlAnterior);
        urlsPreview.delete(input);
    }
    contenedor.replaceChildren();

    if (!archivo) {
        return;
    }

    if (archivo.size > TAMANO_MAXIMO) {
        alert("Cada archivo debe pesar como máximo 5 MB.");
        input.value = "";
        return;
    }

    if (!archivo.type.startsWith("image/")) {
        alert("Selecciona una imagen válida.");
        input.value = "";
        return;
    }

    const urlPreview = URL.createObjectURL(archivo);
    urlsPreview.set(input, urlPreview);
    const imagen = document.createElement("img");
    imagen.src = urlPreview;
    imagen.alt = `Vista previa de ${archivo.name}`;
    imagen.decoding = "async";
    contenedor.appendChild(imagen);
}

fotoFrente.addEventListener("change", () => mostrarPreview(fotoFrente, previewFrente));
fotoReverso.addEventListener("change", () => mostrarPreview(fotoReverso, previewReverso));
comprobanteDomicilio.addEventListener("change", () => mostrarPreview(comprobanteDomicilio, previewComprobante));

document.querySelectorAll("[data-file-input]").forEach((boton) => {
    boton.addEventListener("click", () => {
        const input = document.getElementById(boton.dataset.fileInput);
        if (!input) {
            return;
        }

        if (boton.dataset.capture) {
            input.setAttribute("capture", boton.dataset.capture);
        } else {
            input.removeAttribute("capture");
        }

        input.click();
    });
});

btnContinuar.addEventListener("click", () => {
    if (validarPaso(pasoActual)) {
        mostrarPaso(Math.min(pasoActual + 1, pasos.length));
    }
});

btnAnterior.addEventListener("click", () => {
    mostrarPaso(Math.max(pasoActual - 1, 1));
});

formulario.addEventListener("submit", async function (evento) {
    evento.preventDefault();

    if (!validarPaso(pasoActual)) {
        return;
    }

    if (!token) {
        alert("Este enlace de registro no es válido.");
        return;
    }

    if (telefono.value.length !== 10) {
        mostrarPaso(1);
        telefono.setCustomValidity("El teléfono debe contener exactamente 10 dígitos.");
        telefono.reportValidity();
        telefono.setCustomValidity("");
        return;
    }

    nombreCompleto.value = `${nombres.value.trim()} ${apellidos.value.trim()}`.trim();
    btnEnviar.disabled = true;
    btnEnviar.textContent = "Enviando expediente...";

    try {
        const respuesta = await fetch("/api/registro", {
            method: "POST",
            body: new FormData(formulario),
        });
        const resultado = respuesta.headers.get("content-type")?.includes("application/json")
            ? await respuesta.json()
            : {};

        if (!respuesta.ok) {
            const mensaje = resultado.error
                || (respuesta.status === 413
                    ? "El expediente supera el límite de carga. Cada imagen debe pesar como máximo 5 MB."
                    : `No se pudo enviar el expediente (error ${respuesta.status}).`);
            throw new Error(mensaje);
        }

        formulario.classList.add("oculto");
        document.querySelector(".registro-progreso")?.classList.add("oculto");
        mensajeExito.classList.remove("oculto");
        urlsPreview.forEach((url) => URL.revokeObjectURL(url));
        urlsPreview.clear();
        window.KreditmxNotifications?.toast("Expediente enviado correctamente.", "success");
        window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
        const mensaje = error instanceof TypeError
            ? "No se pudo conectar con el servidor. Revisa tu conexión a internet e intenta enviar de nuevo; tus datos siguen en este formulario."
            : error.message;
        alert(mensaje);
        btnEnviar.disabled = false;
        btnEnviar.innerHTML = 'Enviar expediente <span aria-hidden="true">→</span>';
    }
});

mostrarPaso(1);
