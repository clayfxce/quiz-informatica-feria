/* ===== Quiz de Informática: lógica principal =====
   QUESTIONS viene de js/questions.js (se carga antes que este archivo).
   Rediseño: sin ranking ni guardar puntaje por nombre. */

// ----- Configuración de modos -----
const MODOS = {
  facil:     { nombre: "Fácil",     preguntas: 5, segundos: 60 },
  dificil:   { nombre: "Difícil",   preguntas: 7, segundos: 30 },
  imposible: { nombre: "Imposible", preguntas: 5, segundos: 20 }
};

// Tiempos (milisegundos)
const MS_FEEDBACK_OK = 1000;     // correcta: se marca 1 s
const MS_FEEDBACK_ERROR = 2000;  // incorrecta o sin tiempo: 2 s
const MS_TRANSICION = 2000;      // transición entre pantallas

// ----- Estado de la ronda actual -----
const estado = {
  modo: null,           // "facil" | "dificil" | "imposible"
  preguntas: [],        // preguntas de la ronda, ya mezcladas
  indice: 0,            // pregunta actual
  puntaje: 0,           // aciertos
  respondida: false,    // true cuando ya se bloquearon las opciones
  pantallaActual: "inicio",
  camaraStream: null,   // stream de la webcam (si se activó)
  transitando: false,   // true mientras corre la transición
  temporizadorId: null, // setInterval del temporizador
  avanceId: null        // setTimeout que pasa a la siguiente pregunta
};

// ----- Navegación entre pantallas -----
function irAPantalla(nombre) {
  estado.pantallaActual = nombre;
  if (nombre !== "resultado") {
    detenerCamara();
    lanzarConfetti(false);
  }
  document.querySelectorAll(".pantalla").forEach(function (p) {
    p.classList.toggle("activa", p.dataset.pantalla === nombre);
  });
}

// Cambia de pantalla con la transición de 2 s.
// alMitad: se ejecuta con la pantalla tapada, justo antes de cambiar.
// alTerminar: se ejecuta cuando la transición ya se fue.
function cambiarPantalla(nombre, alMitad, alTerminar) {
  if (estado.transitando) return;
  estado.transitando = true;

  var capa = document.getElementById("transicion");
  var cajas = 6;
  capa.innerHTML = "";
  for (var i = 0; i < cajas; i++) {
    var caja = document.createElement("div");
    caja.className = "caja-transicion";
    caja.style.left = (i * 100 / cajas) + "%";
    caja.style.width = (100 / cajas) + "%";
    caja.style.animationDelay = (i * 0.04) + "s";
    capa.appendChild(caja);
  }
  capa.classList.add("activa");

  // A la mitad (1 s) todo está tapado: aquí cambia la pantalla
  setTimeout(function () {
    if (alMitad) alMitad();
    irAPantalla(nombre);
  }, MS_TRANSICION / 2);

  // Al final se quita la capa
  setTimeout(function () {
    capa.classList.remove("activa");
    capa.innerHTML = "";
    estado.transitando = false;
    if (alTerminar) alTerminar();
  }, MS_TRANSICION);
}

// ----- Funciones del juego -----

// Mezcla un arreglo (Fisher-Yates) y devuelve una copia
function barajar(lista) {
  var a = lista.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// Elige preguntas al azar del modo, sin repetir, y mezcla sus opciones.
// Devuelve copias: el banco original no se modifica.
function mezclarPreguntas(modo) {
  var banco = QUESTIONS.filter(function (q) { return q.modo === modo; });
  var elegidas = barajar(banco).slice(0, MODOS[modo].preguntas);
  return elegidas.map(function (q) {
    var orden = barajar([0, 1, 2, 3]); // posiciones originales en el nuevo orden
    return {
      id: q.id,
      texto: q.texto,
      imagen: q.imagen,
      opciones: orden.map(function (i) { return q.opciones[i]; }),
      correcta: orden.indexOf(q.correcta) // dónde quedó la correcta
    };
  });
}

// Pinta la pregunta con sus 4 opciones.
// Con imagen: panel a la izquierda y opciones apiladas a la derecha.
// Sin imagen: pregunta arriba y opciones en 2x2 abajo.
function mostrarPregunta(pregunta, numero, total) {
  document.getElementById("pregunta-contador").textContent =
    "Pregunta " + numero + " de " + total;
  document.getElementById("pregunta-texto").textContent = pregunta.texto;
  document.getElementById("pantalla-pregunta").classList.toggle("con-imagen", !!pregunta.imagen);

  // Imagen local; si no existe se muestra el nombre exacto del archivo
  var cont = document.getElementById("pregunta-imagen");
  cont.innerHTML = "";
  if (pregunta.imagen) {
    var img = document.createElement("img");
    img.alt = "";
    img.onerror = function () {
      cont.innerHTML = "";
      var falta = document.createElement("div");
      falta.className = "imagen-falta";
      falta.textContent = "Falta: " + pregunta.imagen;
      cont.appendChild(falta);
    };
    img.src = pregunta.imagen;
    cont.appendChild(img);
  }

  // Opciones
  var cajaOpciones = document.getElementById("opciones");
  cajaOpciones.innerHTML = "";
  pregunta.opciones.forEach(function (texto, i) {
    var b = document.createElement("button");
    b.className = "opcion";
    b.textContent = texto;
    b.addEventListener("click", function () { verificarRespuesta(i); });
    cajaOpciones.appendChild(b);
  });
}

// Deja lista la pregunta actual de la ronda (sin arrancar el reloj)
function prepararPregunta() {
  var seg = MODOS[estado.modo].segundos;
  estado.respondida = false;
  ocultarFeedback();
  document.getElementById("pantalla-pregunta").dataset.modo = estado.modo;
  mostrarPregunta(estado.preguntas[estado.indice], estado.indice + 1, estado.preguntas.length);
  pintarTemporizador(seg, seg);
}

// Dibuja el disco y el número; el color va de verde a rojo
function pintarTemporizador(restante, total) {
  var fraccion = Math.max(0, restante / total);
  var color = "var(--verde-facil)";
  if (fraccion <= 0.2)      color = "var(--rojo-dificil)";
  else if (fraccion <= 0.4) color = "var(--naranja-dificil)";
  else if (fraccion <= 0.6) color = "var(--amarillo-dificil)";

  var t = document.getElementById("temporizador");
  t.style.setProperty("--progreso", fraccion * 100);
  t.style.setProperty("--color-timer", color);
  document.getElementById("temporizador-numero").textContent = Math.ceil(restante);
}

// Arranca la cuenta regresiva de la pregunta actual
function iniciarTemporizador(segundos) {
  detenerTemporizador();
  var fin = Date.now() + segundos * 1000;
  function tick() {
    var resto = (fin - Date.now()) / 1000;
    if (resto <= 0) {
      pintarTemporizador(0, segundos);
      detenerTemporizador();
      tiempoAgotado();
      return;
    }
    pintarTemporizador(resto, segundos);
  }
  tick();
  if (estado.temporizadorId === null && !estado.respondida) {
    estado.temporizadorId = setInterval(tick, 100);
  }
}

function detenerTemporizador() {
  if (estado.temporizadorId !== null) {
    clearInterval(estado.temporizadorId);
    estado.temporizadorId = null;
  }
}

// Bloquea las 4 opciones y marca la correcta en verde
function bloquearYMarcar(indiceCorrecto) {
  var botones = document.querySelectorAll("#opciones .opcion");
  botones.forEach(function (b, i) {
    b.disabled = true;
    if (i === indiceCorrecto) b.classList.add("correcta");
  });
}

// Verifica la respuesta elegida
function verificarRespuesta(indiceOpcion) {
  if (estado.respondida) return; // ya respondió, no se puede cambiar
  estado.respondida = true;
  detenerTemporizador();

  var pregunta = estado.preguntas[estado.indice];
  bloquearYMarcar(pregunta.correcta);

  if (indiceOpcion === pregunta.correcta) {
    estado.puntaje++;            // se guarda, no se muestra durante la ronda
    esperarYAvanzar(MS_FEEDBACK_OK);
  } else {
    mostrarFeedback("x");
    esperarYAvanzar(MS_FEEDBACK_ERROR);
  }
}

// Se acabó el tiempo sin responder
function tiempoAgotado() {
  if (estado.respondida) return;
  estado.respondida = true;
  bloquearYMarcar(estado.preguntas[estado.indice].correcta);
  mostrarFeedback("reloj");
  esperarYAvanzar(MS_FEEDBACK_ERROR);
}

// Iconos SVG (X y reloj) para el feedback
var ICONO_X =
  '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="var(--blanco)" stroke="var(--texto)" stroke-width="4"/>' +
  '<g stroke="var(--rojo-score)" stroke-width="14" stroke-linecap="round">' +
  '<line x1="28" y1="28" x2="72" y2="72"/><line x1="72" y1="28" x2="28" y2="72"/></g></svg>';
var ICONO_RELOJ =
  '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="var(--blanco)" stroke="var(--texto)" stroke-width="4"/>' +
  '<g stroke="var(--texto)" stroke-width="7" stroke-linecap="round" fill="none">' +
  '<line x1="50" y1="50" x2="50" y2="22"/><line x1="50" y1="50" x2="68" y2="60"/></g>' +
  '<circle cx="50" cy="50" r="5" fill="var(--texto)"/></svg>';

function mostrarFeedback(tipo) {
  var f = document.getElementById("feedback");
  f.innerHTML = (tipo === "x") ? ICONO_X : ICONO_RELOJ;
  f.hidden = false;
}

function ocultarFeedback() {
  var f = document.getElementById("feedback");
  f.hidden = true;
  f.innerHTML = "";
}

// Espera el tiempo del feedback y pasa a la siguiente pregunta
function esperarYAvanzar(ms) {
  estado.avanceId = setTimeout(siguientePregunta, ms);
}

function siguientePregunta() {
  estado.indice++;
  if (estado.indice >= estado.preguntas.length) {
    // Fin de la ronda: transición hacia el resultado
    cambiarPantalla("resultado", function () {
      mostrarResultado(estado.modo, estado.puntaje);
    });
  } else {
    prepararPregunta();
    iniciarTemporizador(MODOS[estado.modo].segundos);
  }
}

// Devuelve "malo", "bueno" o "perfecto" según el puntaje y el modo
function categoriaScore(modo, puntaje) {
  var total = MODOS[modo].preguntas;
  if (puntaje === total) return "perfecto";
  if (puntaje >= Math.ceil(total / 2)) return "bueno"; // 3-4 de 5, 4-6 de 7
  return "malo";                                        // 0-2 de 5, 0-3 de 7
}

// Frases de tus mockups
var MENSAJES_SCORE = {
  malo:     "Buen intento. ¡Hasta la Próxima!",
  bueno:    "¡Muy buen intento!",
  perfecto: "¡Wow!"
};

// Pinta el puntaje, el color y el mensaje
function mostrarResultado(modo, puntaje) {
  var total = MODOS[modo].preguntas;
  var cat = categoriaScore(modo, puntaje);
  ocultarFeedback();

  var pantalla = document.getElementById("pantalla-resultado");
  pantalla.dataset.modo = modo;
  pantalla.classList.remove("res-malo", "res-bueno", "res-perfecto", "res-perfecto-imposible");
  // Perfecto en Imposible: fondo morado (como en tu mockup), no amarillo
  pantalla.classList.add(cat === "perfecto" && modo === "imposible" ? "res-perfecto-imposible" : "res-" + cat);

  reiniciarCamara();
  pintarBrillos(cat === "perfecto");
  lanzarConfetti(cat === "perfecto");
  document.getElementById("corona").hidden = cat !== "perfecto";

  document.getElementById("resultado-score").textContent = puntaje + " de " + total;
  document.getElementById("resultado-mensaje").textContent = MENSAJES_SCORE[cat];

  // Imposible SOLO se ofrece con 7 de 7 en Difícil
  var desbloquea = (modo === "dificil" && puntaje === total);
  document.getElementById("btn-imposible").hidden = !desbloquea;
}

// ----- Brillos dorados (solo score perfecto) -----
function pintarBrillos(activo) {
  var cont = document.getElementById("brillos");
  cont.innerHTML = "";
  if (!activo) return;
  for (var i = 0; i < 16; i++) {
    var b = document.createElement("span");
    var tam = 2 + Math.random() * 4; // vmin
    b.className = "brillo";
    b.style.width = b.style.height = tam + "vmin";
    b.style.left = (Math.random() * 94) + "%";
    b.style.top = (Math.random() * 90) + "%";
    b.style.animationDelay = (Math.random() * 2) + "s";
    b.style.animationDuration = (1.2 + Math.random() * 1.2) + "s";
    cont.appendChild(b);
  }
}

// ----- Confetti (solo score perfecto) -----
var COLORES_CONFETTI = [
  "var(--amarillo-fondo)",
  "var(--naranja-dificil)",
  "var(--verde-facil)",
  "var(--rojo-vivo)",
  "var(--morado-mockup)",
  "var(--blanco)"
];

function lanzarConfetti(activo) {
  var cont = document.getElementById("confetti");
  if (!cont) return;
  cont.innerHTML = "";
  if (!activo) return;
  for (var i = 0; i < 48; i++) {
    var pieza = document.createElement("span");
    var ancho = 1 + Math.random() * 1.1; // vmin
    var alto = ancho * (1.2 + Math.random() * 0.9);
    pieza.className = "confeti";
    pieza.style.left = (Math.random() * 98) + "%";
    pieza.style.width = ancho + "vmin";
    pieza.style.height = alto + "vmin";
    pieza.style.background = COLORES_CONFETTI[i % COLORES_CONFETTI.length];
    pieza.style.setProperty("--desvio-x", ((Math.random() - 0.5) * 22) + "vw");
    pieza.style.setProperty("--giro", ((Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 360)) + "deg");
    pieza.style.animationDelay = (Math.random() * 2.2) + "s";
    pieza.style.animationDuration = (2.6 + Math.random() * 2) + "s";
    cont.appendChild(pieza);
  }
}

// ----- Webcam en vivo (opcional: si algo falla, se oculta sin errores) -----
function camaraDisponible() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

function activarCamara() {
  var caja = document.getElementById("camara");
  if (!camaraDisponible()) { caja.hidden = true; return; }
  try {
    navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      .then(function (stream) {
        // Si ya se salió de Resultado mientras daba permiso, se apaga
        if (estado.pantallaActual !== "resultado") {
          stream.getTracks().forEach(function (t) { t.stop(); });
          return;
        }
        estado.camaraStream = stream;
        var video = document.getElementById("camara-video");
        video.srcObject = stream;
        video.hidden = false;
        document.getElementById("btn-camara").hidden = true;
        var reproduccion = video.play();
        if (reproduccion && reproduccion.catch) reproduccion.catch(function () {});
      })
      .catch(function () { caja.hidden = true; }); // sin permiso, sin cámara o bloqueada
  } catch (e) {
    caja.hidden = true;
  }
}

function detenerCamara() {
  if (estado.camaraStream) {
    estado.camaraStream.getTracks().forEach(function (t) { t.stop(); });
    estado.camaraStream = null;
  }
  var video = document.getElementById("camara-video");
  video.srcObject = null;
  video.hidden = true;
}

// Deja el recuadro listo con el botón (u oculto si el navegador no soporta cámara)
function reiniciarCamara() {
  detenerCamara();
  document.getElementById("camara").hidden = !camaraDisponible();
  document.getElementById("btn-camara").hidden = false;
}

// Empieza una ronda nueva del modo indicado
function iniciarModo(modo) {
  if (estado.transitando) return; // evita arrancar dos veces durante la transición
  estado.modo = modo;
  estado.preguntas = mezclarPreguntas(modo);
  estado.indice = 0;
  estado.puntaje = 0;
  cambiarPantalla(
    "pregunta",
    function () { prepararPregunta(); },
    function () { iniciarTemporizador(MODOS[modo].segundos); } // el reloj arranca ya sin la transición
  );
}

// ----- Eventos de navegación -----
function conectarEventos() {
  // Botones de modo en Inicio (Fácil / Difícil)
  document.querySelectorAll("[data-modo]").forEach(function (b) {
    b.addEventListener("click", function () { iniciarModo(b.dataset.modo); });
  });

  // Resultado: "Jugar de nuevo" repite el mismo modo, "Volver" regresa a Inicio
  document.getElementById("btn-otra-vez").addEventListener("click", function () {
    iniciarModo(estado.modo);
  });
  document.getElementById("btn-cambiar-modo").addEventListener("click", function () {
    cambiarPantalla("inicio");
  });
  // Empieza el modo Imposible de inmediato (el botón solo existe con 7/7 en Difícil)
  document.getElementById("btn-imposible").addEventListener("click", function () {
    iniciarModo("imposible");
  });

  // Webcam opcional
  document.getElementById("btn-camara").addEventListener("click", activarCamara);
}

// ----- Arranque -----
document.addEventListener("DOMContentLoaded", function () {
  conectarEventos();
  irAPantalla("inicio");
});
