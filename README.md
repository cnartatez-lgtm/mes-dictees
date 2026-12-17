# Mes dictées

Reproductor móvil de dictados de francés A2 para uso educativo con [Solidarité Migrants Rueil](https://solidarite-migrants-rueil.fr/). Se escribe en el cuaderno.

El icono del globo permite elegir los botones en español, francés, inglés, portugués, italiano, chino simplificado, japonés, coreano, árabe o hindi. Se recuerda la elección en cada navegador. La guía de 15 segundos, las fechas, los mensajes, el audio y el texto permanecen en francés.

## Escuchar

Abre el enlace completo de la clase. El botón central reproduce y pausa. Los tres botones de arriba inician la primera lectura, el dictado pausado y el repaso. Puedes arrastrar la onda, saltar diez segundos o repetir la sección actual. Las cuatro velocidades conservan el tono de voz en navegadores compatibles.

«Clases» abre el catálogo ordenado por fecha. El navegador guarda la velocidad, el punto de escucha y los ejercicios realizados en ese dispositivo.

## Compartir

El icono a la derecha del reproductor ofrece un QR y el enlace de estudiante, incluso desde la vista docente. Quien tenga el enlace completo podrá escuchar los audios de la colección sin cuenta ni instalación. Evita publicar enlaces de acceso en el repositorio o en incidencias.

La vista docente permite leer el texto y compartir un enlace que abre la corrección inmediatamente. Para programarla, elige la fecha y la hora local y confirma la solicitud prellenada con una cuenta de GitHub. La solicitud es pública y solo contiene el identificador de la clase, las fechas y la firma. Puedes cambiar la fecha o anular la programación antes de la publicación.

La hora indicada es el momento más temprano de publicación. La ejecución de GitHub Actions y la caché pueden añadir una demora. Al llegar la hora, vuelve a pulsar «Ver texto». Una corrección publicada o compartida ya puede haberse guardado en los dispositivos de la clase.

## Actualizar la colección

1. Conserva una copia privada de `.local/teacher.key`, `.local/lessons.json` y los audios originales. El repositorio solo incluye los datos cifrados. No subas la carpeta `.local`.
2. Instala Node 24, FFmpeg y las dependencias con `npm ci`. Añade el nuevo archivo de ilustración a `public/art`.
3. Añade una entrada a `.local/lessons.json` siguiendo la estructura existente. Usa un identificador nuevo con minúsculas, dígitos y guiones. Los tres tiempos en `chapters` son segundos desde el principio. En `paragraphs`, el primer elemento es el título dictado.
4. Ejecuta `node scripts/pack.mjs`. Usa `--refresh` si sustituyes un audio ya procesado. Los enlaces se guardan en `.local/links.json`.
5. Ejecuta `npm test` y `npm run dev`. Para probar el reproductor, abre la dirección local con el fragmento del enlace de estudiante. Con Google Chrome instalado, `node tests/languages.mjs` comprueba la interfaz local y `node tests/player.mjs` prueba la versión publicada.
6. Revisa las diferencias, guarda los cambios de `public` en la rama `main` y súbelos. El flujo de Pages publica solo esa carpeta.

## Funcionamiento del calendario

El enlace docente deriva dos claves distintas para el acceso de la clase y la programación. La transcripción requiere tanto la clave de clase como la clave específica de la corrección. La rama `calendar` guarda las fechas y las claves de corrección ya publicadas. El secreto de Actions `CALENDAR_KEY` permite validar las solicitudes sin almacenar la clave docente en GitHub.

La primera solicitud pendiente activa el reloj. Este se desactiva al vaciarse la cola. Ante una demora prolongada se puede ejecutar manualmente «Publication des corrections» en GitHub Actions.

Las tipografías se sirven localmente y sus licencias están en `public/fonts`. Los iconos de Lucide incluyen su licencia en `public/lucide-license.txt`. El QR se genera en el navegador mediante uqr. La copia de `node_modules/uqr/dist/index.mjs` y su licencia están en `public/vendor`.
