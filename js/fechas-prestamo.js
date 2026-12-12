/*
 * Fechas de pago quincenales de Kreditmx.
 *
 * Los pagos vencen el dia 15 y el dia 30 de cada mes. Cuando el mes no
 * llega al dia 30 se usa su ultimo dia (por ejemplo, el 28 o 29 de
 * febrero). Si faltan 3 dias o menos para una quincena desde la fecha
 * de inicio, esa quincena se salta y el pago cae en la siguiente.
 */
(function (global) {
    "use strict";

    function aFechaLocal(valor) {
        if (valor instanceof Date) {
            return new Date(
                valor.getFullYear(),
                valor.getMonth(),
                valor.getDate()
            );
        }

        const texto = String(valor);
        const soloFecha = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);

        if (soloFecha) {
            return new Date(
                Number(soloFecha[1]),
                Number(soloFecha[2]) - 1,
                Number(soloFecha[3])
            );
        }

        const fecha = new Date(valor);
        return new Date(
            fecha.getFullYear(),
            fecha.getMonth(),
            fecha.getDate()
        );
    }

    function ultimoDiaDelMes(anio, mes) {
        return new Date(anio, mes, 0).getDate();
    }

    function aISOlocal(valor) {
        const fecha = aFechaLocal(valor);
        const anio = fecha.getFullYear();
        const mes = String(fecha.getMonth() + 1).padStart(2, "0");
        const dia = String(fecha.getDate()).padStart(2, "0");

        return `${anio}-${mes}-${dia}`;
    }

    function anclaQuincenal(anio, mes, dia) {
        const ultimo = ultimoDiaDelMes(anio, mes);
        return new Date(anio, mes - 1, Math.min(dia, ultimo));
    }

    function fechaPagoQuincenal(fechaInicio, numeroPago, fechaPrimerPago) {
        if (fechaPrimerPago) {
            const primerPago = aFechaLocal(fechaPrimerPago);
            if (numeroPago === 1) {
                return primerPago;
            }
            return fechaPagoQuincenal(primerPago, numeroPago - 1);
        }

        const desde = aFechaLocal(fechaInicio);

        let anio = desde.getFullYear();
        let mes = desde.getMonth() + 1;
        let encontrados = 0;

        while (true) {
            for (const dia of [15, 30]) {
                const candidata = anclaQuincenal(anio, mes, dia);
                const diferenciaDias = Math.round((candidata - desde) / 86400000);

                if (diferenciaDias > 3) {
                    encontrados += 1;

                    if (encontrados === numeroPago) {
                        return candidata;
                    }
                }
            }

            mes += 1;

            if (mes > 12) {
                anio += 1;
                mes = 1;
            }
        }
    }

    const api = {
        aFechaLocal: aFechaLocal,
        aISOlocal: aISOlocal,
        fechaPagoQuincenal: fechaPagoQuincenal
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = api;
    }

    global.KreditmxFechas = api;
    global.aFechaLocal = aFechaLocal;
    global.aISOlocal = aISOlocal;
    global.fechaPagoQuincenal = fechaPagoQuincenal;
})(typeof globalThis !== "undefined" ? globalThis : this);
