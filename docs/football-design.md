# Paquete deportivo de fútbol

Se revisaron referencias de la [identidad televisiva de Premier League / DixonBaxi](https://designmuseum.org/exhibitions/beazley-designs-of-the-year/digital-20x/premier-league-on-air-branding), el [proyecto publicado por DixonBaxi](https://vimeo.com/178508705) y la [identidad de UEFA Champions League de 2024](https://www.uefa.com/news-media/news/0290-1badd36e73b2-c3e5755b7fae-1000--uefa-unveils-new-uefa-champions-league-brand-identity/). La tanda de penales sigue la convención de los marcadores del medio, como el de [Uno Overlays](https://overlays.uno/library/1408-Soccer-Shootout-Scorebug---Fresh).

Estas referencias muestran sistemas coherentes de información, identidad y movimiento entre marcador, placas, alineaciones y piezas de transmisión. La aplicación adopta un diseño propio: conserva los colores y logos del evento y usa el color de cada equipo como guía principal.

- **Legibilidad:** buena parte de la audiencia mira en el celular, así que ningún texto de fútbol baja de 20 px en el lienzo de 1920 × 1080. La letra es Bahnschrift, incluida en Windows; en otro sistema se usa Segoe UI o Arial, y las placas están probadas también con Arial.
- **Marcador:** muestra una marca roja por expulsión y el resultado de los penales cuando los hay. Mientras el gol está en pantalla, resalta la cifra del equipo que anotó.
- **Penales:** en período Penales, la tanda aparece debajo del marcador, con una fila por equipo: su total y una marca por cobro, verde si anotó, roja con × si falló y un aro vacío si falta. La × permite distinguirlas sin depender del color. Empieza con cinco cobros, agrega una ronda si siguen empatados y muestra los diez últimos. El resultado en vivo y el final repiten las marcas. La tanda no se ve con el marcador oculto ni bajo una pantalla completa.
- **Jugadas:** bloque con el color y el escudo del equipo, el nombre y una señal a la derecha: marcador en el gol, tarjeta o VAR.
- **Presentación, medio tiempo, resultado en vivo y final:** comparten una misma placa.
- **Contraste:** `utils/teamColor.js` elige texto claro u oscuro sobre los colores del evento y aclara un color de equipo que no se vería sobre la placa.
- **Alineación y árbitros:** se cargan en Configurar evento, Partidos y jugadores. Sin datos, la placa dice "por confirmar".

La salida sigue siendo transparente a 1920 × 1080. Los estilos de fútbol se limitan a `.tv-sports`, sin modificar las plantillas generales. La franja de publicidad es la misma en todos los eventos: ver [Auspiciantes](media-phase-1.md#auspiciantes). Las entradas duran entre 240 y 320 ms; las jugadas con duración también tienen una salida breve. Los movimientos respetan la preferencia de movimiento reducido. No se animan los cambios de reloj.

## Movimiento de logos y escudos

Los escudos entran desde su lado en 760 ms y giran cada 8 s, siempre de cara para que no se lean al revés; el logo del evento también. En la presentación además se inclinan entre vueltas; en medio tiempo giran cada 12 s, porque la pantalla dura minutos; en el final, el ganador (también por penales) avanza sobre un halo, y un empate trata igual a ambos. En gol, tarjetas, alineaciones, estadísticas y resultado en vivo los escudos entran girando. En el marcador, el logo y los escudos giran uno tras otro cada 15 s. En la tanda, el cobro nuevo aparece con un salto breve. Los textos no se mueven después de entrar. Solo se animan `transform` y `opacity`. La vista previa del panel queda quieta.

## Música

Cada una de esas tres pantallas tiene una pieza propia, en `frontend/public/media/music/`. Está apagada por defecto y se activa por evento en **Partido → Música en inicio, medio tiempo y final**.

- Sube y baja de forma gradual, se repite sin corte y calla durante un anuncio en video.
- Solo suena en la salida, no en el panel. Al recargar OBS continúa donde iba.
- No baja el audio del campo: usa **Silenciar campo** si se superponen.
- Para ajustar su volumen, activa **Controlar audio mediante OBS** en la fuente de navegador.
- Es original: `python scripts/generate-music.py` la sintetiza sin muestras ni material de terceros. Para usar otra, reemplaza el archivo `.ogg` con el mismo nombre, siempre que tengas los derechos.

Cada compilación genera `/football-preview.html` a partir de los componentes y estilos reales. La galería usa datos ficticios y permite cambiar el fondo y navegar por las plantillas desde el celular. En esas tres pantallas también reproduce la música, y en ellas, los penales y los auspiciantes permite repetir la entrada. No consulta el backend ni controla OBS.
