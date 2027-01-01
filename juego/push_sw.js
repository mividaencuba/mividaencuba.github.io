// Avisos del juego en el navegador: llegan aunque la pestaña esté cerrada.
self.addEventListener('install', function () {
  self.skipWaiting();
});

function ventanasDelJuego() {
  var base = new URL('./', self.location).href;
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (lista) {
    return lista.filter(function (c) { return c.url.indexOf(base) === 0; });
  });
}

self.addEventListener('push', function (event) {
  var aviso = {};
  try {
    aviso = event.data ? event.data.json() : {};
  } catch (e) {
    aviso = {};
  }
  var datos = aviso.datos || {};
  var ua = self.navigator.userAgent;
  // Safari (Apple) exige mostrar siempre la notificación.
  var apple = /iPhone|iPad|iPod/.test(ua) || (/Safari/.test(ua) && !/Chrome|Chromium/.test(ua));

  event.waitUntil(ventanasDelJuego().then(function (ventanas) {
    var aLaVista = ventanas.filter(function (c) { return c.visibilityState === 'visible'; });
    aLaVista.forEach(function (c) {
      c.postMessage({ push: 'llego', titulo: aviso.titulo, cuerpo: aviso.cuerpo, datos: datos });
    });
    // Con el juego delante basta el aviso de dentro del juego.
    if (!apple && aLaVista.some(function (c) { return c.focused; })) return undefined;
    var opciones = { body: aviso.cuerpo || '', icon: 'icons/Icon-192.png', data: datos };
    if (datos.etiqueta) {
      opciones.tag = datos.etiqueta;
      opciones.renotify = true;
    }
    return self.registration.showNotification(aviso.titulo || 'Mi Vida en Cuba', opciones);
  }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var datos = event.notification.data || {};
  event.waitUntil(ventanasDelJuego().then(function (ventanas) {
    if (ventanas.length > 0) {
      ventanas[0].postMessage({ push: 'tocado', datos: datos });
      return ventanas[0].focus();
    }
    return self.clients.openWindow('./?aviso=' + encodeURIComponent(JSON.stringify(datos)));
  }));
});
