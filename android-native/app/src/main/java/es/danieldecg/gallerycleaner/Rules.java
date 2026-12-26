package es.danieldecg.gallerycleaner;
import java.text.Normalizer;
import java.util.Locale;
final class Rules {
    static final int PENDING=0, CANDIDATE=1, REVIEW=2, PROTECTED=3;
    static String normalize(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT);
    }
    static boolean important(String s) {
        return normalize(s).matches("(?s).*\\b(dni|nie|pasaporte|contrato|factura|iban|justificante|recibo|reserva|billete|certificado|medico|medica|receta|diagnostico|seguridad social|nomina|identidad|pago|transferencia|firma|tarjeta|banco|cita|poliza)\\b.*");
    }
    static boolean screenshot(String folder, String name) {
        String s=normalize(folder+"/"+name);
        return s.contains("screenshot") || s.contains("captura de pantalla") || s.contains("screen_shot") || s.contains("pantallazo");
    }
    static boolean personalFolder(String path) {
        String s=normalize(path);
        return s.contains("dcim/camera") || s.contains("/camera/") || s.startsWith("camera/") || s.contains("favoritos");
    }
    static boolean eligible(int words, int lines, boolean screen, boolean document, boolean personal, boolean important, boolean qr) {
        return !personal && !important && !qr && words>=30 && lines>=5 && (screen || document);
    }
}
