# Pizarra de Pronósticos

Pronósticos deportivos con datos reales de ESPN: fútbol (todas las ligas), NFL, NCAA Football, NBA y NCAA Basketball.

- **Pronósticos:** GitHub Actions ejecuta `build.py` cada 3 horas. Descarga resultados y estadísticas de los últimos meses, ajusta un modelo por equipo (goles, córners, tarjetas, tiros a puerta, faltas y puntos) y publica la web en GitHub Pages.
- **Marcadores en directo:** la página consulta ESPN cada minuto desde el navegador y marca cada selección como acertada o fallada al terminar el partido.
- **Prueba histórica:** cada actualización mide el acierto real de las últimas 4 semanas para cada tipo de apuesta.

## Actualizar a mano
Pestaña **Actions** → **Actualizar pronósticos** → **Run workflow**.

## Aviso
Solo para mayores de 18 años. Ningún modelo garantiza resultados. Los escudos y nombres pertenecen a sus clubes y ligas.
