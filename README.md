# FHECOR Structural Challenge

Prototipo 0.1 para navegadores de escritorio con tres niveles. En el nivel 01, diseña una celosía que salve un río de 12 m con un máximo de 10.000 créditos. El tablero cuesta 1.800 créditos y los dos estribos están fijados de antemano.

## Cómo jugar

1. Elige un perfil y haz clic en dos nodos distintos para unirlos. Con **Tirante de acero** también puedes unir un anclaje cuadrado de la orilla a un nodo elevado.
2. Usa **Consultar** para ver las propiedades de una barra o **Eliminar** para retirarla.
3. Pulsa **PROBAR PUENTE**. El camión representa siete casos de carga independientes de 20 kN, uno por cada nodo interior del tablero. Cada caso incluye 0,5 kN de peso del tablero por nodo interior.
4. Si el diseño supera los límites de estabilidad, resistencia y desplazamiento, obtendrás más puntos cuanto menos gastes. Puedes modificar la estructura y volver a probarla.

## Nivel 02 · Edificio con archivo

Diseña la estructura de una franja tributaria de 3 m en un edificio de cuatro plantas. Empieza por una cuadrícula vacía y coloca cada pilar y cada viga uniendo dos nodos. Las cimentaciones se sitúan en los ejes 0, 6, 12 y 18 m y tienen capacidades distintas. Debe quedar libre una sala de 6 m en planta baja y los archivos de las plantas 3 y 4 cargan 8 kN/m² de uso. Usa Consultar para retirar o cambiar el perfil de una pieza y seguir las cargas.

`building.ts` comprueba vigas biapoyadas bajo cargas repartidas y puntuales, y pilares a compresión bajo cargas verticales. Los pilares superiores entregan su axil a un pilar inferior alineado o a la viga que los recibe. La flecha máxima se estima muestreando la solución de la viga. El nivel no modela uniones rígidas ni estabilidad lateral. `building-ui.ts` contiene la pantalla y la ficha técnica.

## Nivel 03 · Hangar industrial

Diseña una cubierta metálica de 24 m de luz entre apoyos laterales y deja libre el gálibo de 8 m. Une los nodos de la línea inferior con perfiles y tirantes. `industrial.ts` reutiliza el motor del puente para comprobar peso propio, carga repartida de cubierta, un equipo suspendido descentrado y succión de viento. El resultado muestra la flecha vertical y la ficha de cada barra indica su caso crítico. `industrial-ui.ts` contiene la pantalla del hangar.

## Código y comprobaciones

- `config.ts` contiene materiales, precios, carga y límites ficticios.
- `engine.ts` ensambla la matriz de rigidez de una celosía plana y resuelve los desplazamientos por Cholesky. A partir de ellos calcula los esfuerzos axiles y la utilización.
- `cables.ts` resuelve el equilibrio con tirantes que pierden rigidez al quedar flojos.
- `game.ts` gestiona costes y reglas, y toma los máximos de los siete casos.
- `ui.ts`, `index.html` y `style.css` dibujan la escena SVG y gestionan el ratón.
- `engine.test.mjs` comprueba casos analíticos y reglas del juego.

Con Node.js 22.16 o posterior, `npm ci` instala las dos dependencias de desarrollo directas. `npm test` ejecuta las pruebas, `npm run dev` abre el servidor de desarrollo y `npm run build` genera la web estática en `dist`.

### GitHub Pages

La versión pública se sirve desde `gh-pages`. Para actualizarla, genera la salida con `npm run build -- --base=./` y publica el contenido de `dist` en la raíz de esa rama, conservando `.nojekyll`.

### Cloudflare Pages

Conecta el repositorio mediante la integración de GitHub de Pages y autoriza el acceso a Fhecor-builder. Selecciona la rama que contiene el prototipo, deja la raíz del proyecto por defecto e indica `npm run build` y `dist` como comando de compilación y directorio de salida. Usa Node.js 22 o posterior.

## Alcance del modelo

La simulación utiliza barras articuladas elásticas lineales, cargas estáticas, tirantes sin pretensado que trabajan solo a tracción y una reducción simplificada de la capacidad a compresión con la longitud. El camión se anima de forma independiente de los resultados. Las barras que se cruzan dibujadas solo comparten un nudo si ambas terminan en él. El tablero participa como cordón inferior. El modelo es lúdico y educativo y queda fuera del ámbito del dimensionamiento de estructuras reales.
