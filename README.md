# Pizarra de Pronósticos

Herramienta de análisis deportivo: **no es una casa de apuestas**, no recibe dinero ni apuesta por nadie. Según el perfil de riesgo que elijas, te muestra la mejor opción de cada partido con su **probabilidad real** y su **cuota justa**.

- **App:** https://diego-pronosticos.github.io/Pizarra-/
- **Pizarra de Póker (estudio):** https://diego-pronosticos.github.io/Pizarra-/poker.html
- **Página para compartir e instalar:** https://diego-pronosticos.github.io/Pizarra-/instalar.html

## Qué hace
- Fútbol (unas 60 competiciones, Champions incluida), NFL, NCAA Football, NBA y NCAA Basketball, con los próximos 14 días.
- Ganador, goles, córners, tarjetas, tiros a puerta, faltas, goleadores, hándicaps y puntos.
- Perfiles de riesgo (segura, media, arriesgada) con la mejor opción marcada y filtro de valor con colchón.
- **Mi combo**: probabilidad real del combo, cuota justa, veredicto de valor y sustitución de mercados para Kalshi.
- Acierto real comprobado por perfil, por banda y por mercado (siempre con el número de casos).
- Forma reciente, cara a cara y marcadores en directo, con las selecciones marcadas como acertadas o falladas.
- Cuentas de usuario: favoritos, pronósticos guardados con tu acierto, combos guardados y ajustes sincronizados.
- App instalable (PWA) que funciona sin conexión.

## Pizarra de Póker
`poker.html` es una herramienta de **estudio** de Texas Hold'em y Omaha PLO5, en una sola página. Las cartas se ponen a mano: no se conecta a ninguna mesa ni lee la pantalla. No usar durante partidas en línea. +18, juego responsable.
- **Equity**: Monte Carlo de 20.000 repartos (en un Web Worker, unos 100 ms) contra 1–9 rivales (1–8 en PLO5) con cartas al azar.
- **Pot odds**: equity mínima = pago ÷ (pozo + pago), veredicto y tamaños de subida del 50/75/100%.
- **Outs**: cuenta las cartas que mejoran la jugada (color, escalera, trío, full…) y aplica la regla del 2 y del 4.
- **Rangos**: tabla de apertura por posición (6 jugadores) en Hold'em y puntuación de fuerza 0–100 en PLO5.

## Cómo funciona
- `build.py` descarga de ESPN los resultados de los últimos meses, ajusta un modelo por equipo y estadística y genera `data.json`. GitHub Actions lo ejecuta cada 3 horas y publica la web en GitHub Pages.
- `index.html` es la app; `cuenta.js`, las cuentas de usuario (Supabase); `sw.js`, el modo sin conexión.
- `supabase/schema.sql`: tablas y reglas de seguridad de la base de datos.
- `tools/`: generadores del icono y de la tarjeta para compartir.

## Actualizar a mano
Pestaña **Actions** → **Actualizar pronósticos** → **Run workflow**.

## Aviso
Solo para mayores de 18 años. Ningún modelo garantiza resultados. Los datos proceden de ESPN para uso personal; los escudos y nombres pertenecen a sus clubes y ligas.
