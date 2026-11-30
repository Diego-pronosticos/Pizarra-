# Pizarra de Pronósticos: propósito, mejoras y función principal

**Web:** https://diego-pronosticos.github.io/Pizarra-/

## Qué es la app

No es una aplicación de apuestas: no recibe dinero ni apuesta por nadie. Es una **herramienta de análisis y recomendación**. Según el nivel de riesgo que elija la persona, le muestra la mejor opción (segura, media o arriesgada), con su **probabilidad real** y su **cuota justa**. La decisión final es siempre de la persona.

## Lo que ya hacía bien

- Descarga datos de ESPN (goles, córners, tarjetas, tiros, faltas y puntos) y estima la fuerza ofensiva y defensiva de cada equipo, con más peso a los partidos recientes.
- Calcula la cuota justa (1 ÷ probabilidad) para compararla con lo que paga la casa.
- Muestra el «acierto real» de las últimas 4 semanas.
- Declara sus límites: no conoce lesiones, alineaciones, árbitros, clima ni motivación.

## Las 5 mejoras: estado

| # | Mejora | Estado |
|---|---|---|
| 1 | **Perfiles de riesgo claros.** Segura ≥75 %, Media 55–75 %, Arriesgada <55 % (desde el 25 %). La app marca con ★ la mejor opción de cada partido para el perfil elegido y puede sugerir un combo completo para ese perfil. | ✅ Hecho |
| 2 | **Probabilidad real combinada.** El combo multiplica las probabilidades de cada elección y lo dice en palabras: «De cada 100 veces, sale unas 3». | ✅ Hecho |
| 3 | **Cuota justa como filtro de valor.** Cada selección indica «valor si pagan X o más», con un colchón del 5 % (o del 10 %, a elegir). En el combo, el veredicto es «Tiene valor» o «Sin valor», y dice cuánto deberían pagar para que lo tuviera. | ✅ Hecho |
| 4 | **Acierto real por perfil y por banda.** «Las seguras acertaron X % en 4 semanas (N selecciones)» y la tabla «¿Acierta de verdad?»: cuando el modelo dice 70–80 %, cuántas veces salió. Siempre con la N. | ✅ Hecho |
| 5 | **Local/visitante y forma reciente; xG.** Se probó con 2.289 partidos reales (ver abajo). | ✅ Probado; se aplicó lo que mejora |

### Resultado de la mejora 5 (prueba con 2.289 partidos de las últimas 4 semanas)

Medida: *log-loss* del resultado 1X2. Cuanto más bajo, mejor.

| Variante | Error |
|---|---|
| Modelo anterior | 0,9613 |
| Fuerza separada de local y de visitante | 0,9758 (peor) |
| Lo mismo, con mucha contracción | 0,9593 (igual que sin ella) |
| **Goles esperados aproximados por tiros** | **0,9593 (mejor)** |
| **+ memoria de 120 días en lugar de 75** | **0,9579 (mejor)** |

- **xG:** ESPN no publica el xG total de cada equipo en sus datos, solo valores sueltos de algunos jugadores, y requeriría miles de consultas extra. Se usa en su lugar una aproximación basada en tiros a puerta y tiros fuera, mezclada al 50 % con los goles reales. Mejora el modelo.
- **Local/visitante por separado:** empeora o no cambia nada, porque cada equipo tiene pocos partidos de cada tipo y aparece ruido. Se mantiene la ventaja de local general. Se puede activar con `VENUE=1` para volver a probarla con más datos.
- **Forma reciente:** dar más peso a los partidos de las últimas semanas (40 días) empeora; 120 días es el mejor equilibrio.

### Calibración actual (lo que dice el modelo frente a lo que salió, fútbol)

| El modelo dice | Salió | Casos |
|---|---|---|
| 50–60 % | 54 % | 30.983 |
| 60–70 % | 64 % | 31.658 |
| 70–80 % | 74 % | 35.595 |
| 80–90 % | 83 % | 37.373 |
| 90–100 % | 92 % | 65.112 |

## Función principal: «Mi combo» (arma tu combo y mira tu probabilidad real)

- La sección **«Mi combo»** está en la página, encima de las competiciones, y también en el botón flotante. Pulsa **+** en las selecciones de cada partido para añadirlas, o usa **«★ Sugerir combo para mi perfil»**. Al quitar o añadir elecciones, todo se recalcula al instante.
- Resumen: «Tu combo de 8 elecciones: probabilidad real 5,8 %. De cada 100 veces, sale unas 6. Cuota justa: 17,2. Perfil: arriesgada.»
- La app multiplica las probabilidades: esa es la **probabilidad real de ganarlo todo junto**, que muestra en palabras («De cada 100 veces, sale unas 3»), junto con el perfil del combo y su cuota justa.
- Escribe **lo que apuestas** y **lo que te pagan en total** (por ejemplo, $98,40 → $1.443). La app compara y da el veredicto: **tiene valor / sin valor**, la pérdida o ganancia media a la larga y si encaja con tu perfil.
- Si dos selecciones son del mismo partido, avisa de que están relacionadas y la probabilidad puede ser algo distinta.
- **Selecciones que no están en la app** (por ejemplo, de Kalshi): se pueden añadir a mano con tu propia estimación de probabilidad.
- **Subir una apuesta de Kalshi automáticamente:** no es posible en una web estática sin un servicio que lea capturas o se conecte a Kalshi. Por ahora se hace a mano, selección por selección.

### Ejemplos

- 8 selecciones al 70 % → 5,8 % real. Al 80 % → 17 %. Por eso un combo largo paga mucho: casi nunca sale completo.
- 5 selecciones al 70 % → 17 %; 10 al 70 % → 2,8 %.
- **Combo real:** 10 mercados, $98,40, pago máximo $1.443. La probabilidad que implica el pago es 6,8 %; la combinada real, ~3 %. La app habría dicho antes de pagar: «probabilidad real ~3 %, combo muy arriesgado, sin valor». Acertó 5 de 10 y se perdieron los $98,40.

## Nota honesta

Ninguna app elimina el riesgo. El fútbol de un solo día es ruidoso, y un buen modelo acierta el 52–55 % en partidos igualados. Lo que sí hace esta herramienta es que decidas **sabiendo tu probabilidad real** y si el pago compensa el riesgo. Solo para mayores de 18 años. Apuesta solo lo que puedas permitirte perder.
