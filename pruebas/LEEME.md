# Pruebas del lector (solo datos ficticios)
- `python3 generar.py && python3 generar_pdf.py` crea los Excel, CSV y PDF de prueba.
- `node comparar.cjs` compara cada valor leído con el esperado. `node textos.cjs` y `node pdf.mjs`, lo mismo con las reglas y los PDF.
- `pantalla.mjs` y `servidor.mjs` necesitan un servidor local (`wrangler pages dev`, puerto 8790) con una base de datos LOCAL y jugadoras ficticias. Nunca contra la web real.
