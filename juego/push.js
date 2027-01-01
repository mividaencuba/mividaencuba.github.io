// Puente entre el juego y las notificaciones del navegador.
(function () {
  var APAGADO = 'push_apagado';
  var PREGUNTADO = 'push_preguntado';
  var oyente = null;
  var pendientes = [];

  function leer(clave) {
    try { return localStorage.getItem(clave); } catch (e) { return null; }
  }

  function poner(clave, valor) {
    try {
      if (valor === null) localStorage.removeItem(clave);
      else localStorage.setItem(clave, valor);
    } catch (e) { /* Sin almacenamiento: no se recuerda. */ }
  }

  function soportado() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function esIos() {
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function instalada() {
    return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  }

  // En iPhone solo hay avisos con el juego puesto en la pantalla de inicio.
  function estado() {
    if (!soportado()) return esIos() && !instalada() ? 'instalar' : 'no';
    if (Notification.permission === 'denied') return 'bloqueado';
    return Notification.permission === 'granted' && leer(APAGADO) !== '1' ? 'activo' : 'apagado';
  }

  function entregar(mensaje) {
    var texto = JSON.stringify(mensaje);
    if (oyente) oyente(texto);
    else pendientes.push(texto);
  }

  function esperarActivo(registro) {
    if (registro.active) return registro;
    var trabajador = registro.installing || registro.waiting;
    return new Promise(function (listo, falla) {
      trabajador.addEventListener('statechange', function () {
        if (trabajador.state === 'activated') listo(registro);
        else if (trabajador.state === 'redundant') falla(new Error('sin_trabajador'));
      });
    });
  }

  function bytes(base64) {
    var crudo = atob(base64.replace(/-/g, '+').replace(/_/g, '/'));
    var salida = new Uint8Array(crudo.length);
    for (var i = 0; i < crudo.length; i++) salida[i] = crudo.charCodeAt(i);
    return salida;
  }

  // Ámbito aparte para no chocar con lo demás que registre la página.
  function suscribir(clave) {
    return navigator.serviceWorker
      .register('push_sw.js', { scope: 'push-avisos/' })
      .then(esperarActivo)
      .then(function (registro) {
        return registro.pushManager.getSubscription().then(function (actual) {
          return actual || registro.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: bytes(clave),
          });
        });
      })
      .then(function (suscripcion) {
        var json = suscripcion.toJSON();
        return JSON.stringify({ endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth });
      });
  }

  // La suscripción que ya existe, sin crear ninguna.
  function suscripcionActual() {
    if (!soportado()) return Promise.resolve(null);
    return navigator.serviceWorker.getRegistration('push-avisos/').then(function (registro) {
      if (!registro || registro.scope.indexOf('push-avisos') < 0) return null;
      return registro.pushManager.getSubscription();
    });
  }

  window.miPush = {
    estado: estado,
    // Se llama desde un toque: el navegador solo pregunta así.
    activar: function (clave) {
      if (!soportado()) return Promise.resolve('');
      return Promise.resolve(Notification.requestPermission()).then(function (respuesta) {
        if (respuesta !== 'granted') return '';
        poner(APAGADO, null);
        return suscribir(clave);
      });
    },
    // Con el permiso ya dado, la suscripción sin preguntar nada.
    actual: function (clave) {
      return estado() === 'activo' ? suscribir(clave) : Promise.resolve('');
    },
    direccion: function () {
      return suscripcionActual().then(function (s) { return s ? s.endpoint : ''; });
    },
    // Devuelve la dirección que se dio de baja, o vacío.
    apagar: function () {
      poner(APAGADO, '1');
      return suscripcionActual().then(function (s) {
        if (!s) return '';
        var direccion = s.endpoint;
        return s.unsubscribe().then(function () { return direccion; });
      });
    },
    // La pregunta al entrar se hace una sola vez por navegador.
    preguntar: function () {
      var actual = estado();
      return leer(PREGUNTADO) !== '1' && (actual === 'apagado' || actual === 'instalar');
    },
    preguntado: function () { poner(PREGUNTADO, '1'); },
    escuchar: function (funcion) {
      oyente = funcion;
      pendientes.splice(0).forEach(function (texto) { funcion(texto); });
    },
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (evento) {
      if (evento.data && evento.data.push) entregar(evento.data);
    });
    navigator.serviceWorker.startMessages();
  }

  // El juego se abrió tocando una notificación.
  var url = new URL(window.location.href);
  var aviso = url.searchParams.get('aviso');
  if (aviso) {
    try { entregar({ push: 'tocado', datos: JSON.parse(aviso) }); } catch (e) { /* Aviso roto. */ }
    url.searchParams.delete('aviso');
    window.history.replaceState(window.history.state, '', url.href);
  }
})();
