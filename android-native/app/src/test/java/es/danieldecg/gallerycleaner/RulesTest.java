package es.danieldecg.gallerycleaner;
import org.junit.Test;
import static org.junit.Assert.*;
public class RulesTest {
 @Test public void recognizedScreenshot(){assertTrue(Rules.eligible(80,9,true,false,false,false,false));}
 @Test public void personalOverrides(){assertFalse(Rules.eligible(80,9,true,true,true,false,false));}
 @Test public void importantOverrides(){assertFalse(Rules.eligible(80,9,true,true,false,true,false));}
 @Test public void qrOverrides(){assertFalse(Rules.eligible(80,9,true,true,false,false,true));}
 @Test public void incidentalText(){assertFalse(Rules.eligible(6,2,true,false,false,false,false));}
 @Test public void unknownPhoto(){assertFalse(Rules.eligible(80,9,false,false,false,false,false));}
 @Test public void words(){assertTrue(Rules.important("Informe médico"));assertTrue(Rules.important("DNI: 123"));}
}
