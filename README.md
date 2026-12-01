# Atril

Aplicación web para aprender a leer música en las siete claves del solfeo, con afinación exacta.

**Ver la app:** https://cljuarez97.github.io/atril/

## Qué incluye

- **Explorar:** pentagrama interactivo y piano de 88 teclas (La0–Do8). Cada nota muestra su nombre, frecuencia, posición en el pentagrama y cómo se escribe en las otras seis claves.
- **Tonalidades:** círculo de quintas con las 15 armaduras mayores y sus relativas menores. Escala mayor y menor (natural, armónica y melódica) con grados, funciones y distancias, y cadencia I–IV–V7–I.
- **Lectura:** práctica de "¿qué nota es?" en las claves que elijas, con líneas adicionales y alteraciones opcionales. Se responde con botones, teclado (1–7) o el piano.
- **Intervalos:** de oído y de lectura, melódicos o armónicos, del nivel básico a los doce intervalos.

Claves: Sol en 2ª, Fa en 4ª y 3ª, y Do en 1ª, 2ª, 3ª y 4ª.

## Afinación

Temperamento igual: `f = La4 × 2^((n − 69) / 12)`, con La4 configurable (440 Hz ISO 16, 442, 443, 415 barroco o 432). Las octavas usan el índice científico (Do4 = Do central, 261,63 Hz) y cada nota suena en su altura real, sin importar la clave en que esté escrita.

En las claves de Do en 1ª, Do en 2ª y Fa en 3ª no hay una única convención para colocar las alteraciones de la armadura; se usa la colocación tradicional más común.

## Estructura

- `index.html`: marcado de la app.
- `assets/js/theory.js`: teoría musical pura (claves, armaduras, escalas, ortografía de notas, intervalos). No toca el DOM.
- `assets/js/app.js`: interfaz, grabado del pentagrama en SVG y síntesis de audio con Web Audio.
- `assets/css/styles.css`: estilos con modo claro y oscuro.
- `tests/`: pruebas de la teoría con el runner nativo de Node.

Sin dependencias ni paso de build. Las tipografías (incluida Noto Music para los símbolos musicales) se cargan de Google Fonts.

## Desarrollo

```bash
python3 -m http.server 4321   # http://localhost:4321
node --test                   # pruebas (Node 18 o superior)
```

Creado por César Leonardo Juárez Lorenzana.
