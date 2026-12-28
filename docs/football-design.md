# Paquete deportivo de fútbol

Se revisaron referencias de la [identidad televisiva de Premier League / DixonBaxi](https://designmuseum.org/exhibitions/beazley-designs-of-the-year/digital-20x/premier-league-on-air-branding), el [proyecto publicado por DixonBaxi](https://vimeo.com/178508705) y la [identidad de UEFA Champions League de 2024](https://www.uefa.com/news-media/news/0290-1badd36e73b2-c3e5755b7fae-1000--uefa-unveils-new-uefa-champions-league-brand-identity/).

Estas referencias muestran sistemas coherentes de información, identidad y movimiento entre marcador, placas, alineaciones y piezas de transmisión. La aplicación adopta un diseño propio: conserva los colores y logos del evento y usa el color de cada equipo como guía principal.

- **Legibilidad:** buena parte de la audiencia mira en el celular, así que ningún texto de fútbol baja de 20 px en el lienzo de 1920 × 1080. La letra es Bahnschrift, incluida en Windows; en otro sistema se usa Segoe UI o Arial, y las placas están probadas también con Arial.
- **Marcador:** muestra una marca roja por expulsión y el resultado de los penales cuando los hay. Mientras el gol está en pantalla, resalta la cifra del equipo que anotó.
- **Jugadas:** bloque con el color y el escudo del equipo, el nombre y una señal a la derecha: marcador en el gol, tarjeta o VAR.
- **Presentación, medio tiempo, resultado en vivo y final:** comparten una misma placa.
- **Contraste:** `utils/teamColor.js` elige texto claro u oscuro sobre los colores del evento y aclara un color de equipo que no se vería sobre la placa.
- **Alineación y árbitros:** se cargan en Configurar evento, Partidos y jugadores. Sin datos, la placa dice "por confirmar".

La salida sigue siendo transparente a 1920 × 1080. Los cambios visuales se limitan a `.tv-sports`, sin modificar las plantillas generales ni la publicidad. Las entradas duran entre 240 y 320 ms; las jugadas con duración también tienen una salida breve. Los movimientos respetan la preferencia de movimiento reducido. No se animan los cambios de reloj ni se añaden sonidos.

Cada compilación genera `/football-preview.html` a partir de los componentes y estilos reales. La galería usa datos ficticios y permite cambiar el fondo y navegar por las plantillas desde el celular. No consulta el backend ni controla OBS.
