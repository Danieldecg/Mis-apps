# Gallery Cleaner para Android (beta)

Aplicación Android independiente, conserva intacta la aplicación web del repositorio. Requiere Android 11 o superior. OCR latino, detección de caras, etiquetado de imágenes y códigos de barras con modelos ML Kit integrados. No solicita INTERNET. El análisis se conserva localmente; no almacena el texto reconocido.

1. Concede acceso completo o parcial a imágenes.
2. Pulsa Analizar. Pausar detiene el procesamiento tras la imagen actual; Analizar continúa usando la caché.
3. Revisa las candidatas o la categoría Revisión. Pulsa cada miniatura para verla y protegerla. Selección masiva de candidatas solamente.
4. La simulación se activa por defecto. Desactívala únicamente tras comprobar los resultados con imágenes de prueba.
5. Revisa el resumen de cada lote (hasta 200), y confirma en el diálogo de Android. No existe borrado directo ni vaciado automático.

La clasificación es heurística: puede equivocarse. La ausencia de una cara detectada no implica ausencia de personas. Las palabras importantes y códigos detectados provocan revisión; las fotos de cámara, favoritas, recientes, protegidas manualmente o con indicios personales se excluyen. La fecha de protección es conservadora y usa la fecha más reciente disponible. Revisa todos los archivos antes de confirmar. Las carpetas privadas no son accesibles.

Limitaciones de la beta: sin identificación de duplicados ni agrupación por plantilla, sin ejecución persistente en segundo plano, sin borrado definitivo y sin garantía de precisión; la interfaz se prueba en dispositivo real antes de uso habitual. La APK de prueba está firmada con la clave debug del runner; versiones posteriores podrían requerir reinstalación. Para actualizaciones permanentes hace falta una clave de firma privada estable. El espacio puede seguir ocupado en la papelera.

Compilación: JDK 17, Gradle 8.9, Android SDK 35. Desde android-native, ejecutar gradle testDebugUnitTest assembleDebug. La APK se genera en app/build/outputs/apk/debug/app-debug.apk.
