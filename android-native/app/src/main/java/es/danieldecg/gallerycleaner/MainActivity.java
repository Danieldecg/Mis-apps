package es.danieldecg.gallerycleaner;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.util.LruCache;
import android.util.Size;
import android.view.*;
import android.widget.*;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;
import com.google.mlkit.vision.label.ImageLabeling;
import com.google.mlkit.vision.label.ImageLabeler;
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final int ACCESS=41, TRASH=42, TEAL=0xff0f766e, BG=0xfff1f5f5;
    private static final long DAYS=86400000L;
    private static final String[] COLS={
        MediaStore.Images.Media._ID, MediaStore.Images.Media.DISPLAY_NAME,
        MediaStore.Images.Media.RELATIVE_PATH, MediaStore.Images.Media.SIZE,
        MediaStore.Images.Media.DATE_MODIFIED, MediaStore.Images.Media.DATE_TAKEN,
        MediaStore.Images.Media.DATE_ADDED, MediaStore.Images.Media.IS_FAVORITE,
        MediaStore.Images.Media.VOLUME_NAME, MediaStore.Images.Media.GENERATION_MODIFIED,
        MediaStore.Images.Media.IS_TRASHED
    };
    private static final Pattern PERSONAL=Pattern.compile("(?i).*(person|people|human|face|selfie|portrait|child|baby|family|friend|dog|cat|pet|animal|bird|wildlife|nature|landscape|mountain|beach|forest|sky|flower|food).*");
    private static final Pattern DOC=Pattern.compile("(?i).*(document|text|paper|receipt|screenshot|font|invoice|letter|writing).*");
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ExecutorService thumbs=Executors.newFixedThreadPool(2);
    private final LruCache<String,Bitmap> images=new LruCache<String,Bitmap>(16*1024*1024) {
        @Override protected int sizeOf(String k,Bitmap b){return b.getAllocationByteCount();}
    };
    private final ArrayList<Photo> all=new ArrayList<>(), shown=new ArrayList<>();
    private final Set<String> selected=new HashSet<>();
    private final ArrayList<Photo> requested=new ArrayList<>();
    private volatile boolean scanning, cancelled, destroyed;
    private boolean trashPending, updatingFolders;
    private int age=30;
    private Spinner folder, category;
    private TextView status, totals, accessText;
    private Button scan, stop, selectAll, trash;
    private Switch simulation;
    private GridView grid;
    private GalleryAdapter adapter;
    private SharedPreferences prefs;
    private Cache cache;

    static final class Photo {
        final Uri uri; final String name,folder,key;
        final long size,modified,created,generation; final boolean favorite,trashed;
        int kind=Rules.PENDING; String reason="Pendiente de analizar";
        Photo(Cursor c){
            String volume=c.getString(8);
            uri=ContentUris.withAppendedId(MediaStore.Images.Media.getContentUri(volume),c.getLong(0));
            name=Objects.toString(c.getString(1),"Imagen");
            folder=Objects.toString(c.getString(2),"Sin carpeta");
            size=c.getLong(3); modified=c.getLong(4);
            created=Math.max(c.getLong(5),Math.max(c.getLong(6),modified)*1000L);
            favorite=c.getInt(7)!=0; generation=c.getLong(9); trashed=c.getInt(10)!=0;
            key=uri+"|"+size+"|"+modified+"|"+generation+"|"+name;
        }
    }
    final class Cache extends SQLiteOpenHelper {
        Cache(){super(MainActivity.this,"analysis.db",null,1);}
        @Override public void onCreate(SQLiteDatabase db){db.execSQL("CREATE TABLE results(k TEXT PRIMARY KEY, kind INTEGER, reason TEXT)");}
        @Override public void onUpgrade(SQLiteDatabase db,int a,int b){}
        void read(Photo p){try(Cursor c=getReadableDatabase().rawQuery("SELECT kind,reason FROM results WHERE k=?",new String[]{p.key})){if(c.moveToFirst()){p.kind=c.getInt(0);p.reason=c.getString(1);}}}
        void write(Photo p,int kind,String reason){getWritableDatabase().execSQL("INSERT OR REPLACE INTO results(k,kind,reason) VALUES(?,?,?)",new Object[]{p.key,kind,reason});}
    }

    @Override public void onCreate(Bundle state){
        super.onCreate(state); prefs=getSharedPreferences("settings",MODE_PRIVATE); cache=new Cache();
        age=prefs.getInt("age",30);
        LinearLayout root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(dp(12),dp(10),dp(12),dp(8)); root.setBackgroundColor(BG);
        TextView heading=text("Gallery Cleaner",25); heading.setTextColor(TEAL); heading.setTypeface(null,1); root.addView(heading);
        accessText=text("",12); root.addView(accessText);
        LinearLayout actions=row(); Button grant=button("Permisos",v->askAccess()); scan=button("Analizar",v->startScan()); stop=button("Pausar",v->{cancelled=true;status.setText("Deteniendo…");}); stop.setEnabled(false);
        addEqual(actions,grant);addEqual(actions,scan);addEqual(actions,stop);root.addView(actions);
        status=text("Concede acceso a las imágenes para comenzar.",14);root.addView(status);
        LinearLayout filters=row(); folder=new Spinner(this); category=new Spinner(this);
        setOptions(folder,Collections.singletonList("Todas las carpetas"));
        setOptions(category,Arrays.asList("Candidatas","Revisión","Protegidas","Pendientes","Todas"));
        addEqual(filters,folder);addEqual(filters,category);root.addView(filters);
        AdapterView.OnItemSelectedListener listener=new AdapterView.OnItemSelectedListener(){
            public void onItemSelected(AdapterView<?> p,View v,int position,long id){if(!updatingFolders){selected.clear();refresh();}}
            public void onNothingSelected(AdapterView<?> p){}
        };
        folder.setOnItemSelectedListener(listener);category.setOnItemSelectedListener(listener);
        LinearLayout settings=row(); simulation=new Switch(this);simulation.setText("Simulación");simulation.setChecked(prefs.getBoolean("simulation",true));
        simulation.setOnCheckedChangeListener((b,on)->{selected.clear();prefs.edit().putBoolean("simulation",on).apply();refresh();});
        addEqual(settings,simulation); Button protectAge=button("Antigüedad: "+age+" d",v->{
            String[] labels={"7 días","15 días","30 días","90 días","Sin límite"};int[] vals={7,15,30,90,0};
            new AlertDialog.Builder(this).setTitle("Proteger imágenes recientes").setItems(labels,(d,i)->{age=vals[i];prefs.edit().putInt("age",age).apply();((Button)v).setText("Antigüedad: "+age+" d");selected.clear();refresh();}).show();
        });addEqual(settings,protectAge);root.addView(settings);
        grid=new GridView(this);grid.setNumColumns(3);grid.setHorizontalSpacing(dp(5));grid.setVerticalSpacing(dp(5));grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        adapter=new GalleryAdapter();grid.setAdapter(adapter);grid.setOnItemClickListener((p,v,pos,id)->detail(shown.get(pos)));
        root.addView(grid,new LinearLayout.LayoutParams(-1,0,1));
        totals=text("",14);root.addView(totals);
        LinearLayout bottom=row();selectAll=button("Seleccionar candidatas",v->{for(Photo p:shown)if(effective(p)==Rules.CANDIDATE&&!locked(p))selected.add(p.key);refresh();});
        Button clear=button("Limpiar selección",v->{selected.clear();refresh();});addEqual(bottom,selectAll);addEqual(bottom,clear);root.addView(bottom);
        trash=button("Revisar envío a papelera",v->confirmTrash());trash.setTextColor(Color.WHITE);trash.setBackgroundTintList(android.content.res.ColorStateList.valueOf(TEAL));root.addView(trash);
        setContentView(root); updateAccess();refresh();
        if(hasAccess())inventory(false);
    }
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    TextView text(String value,int sp){TextView t=new TextView(this);t.setText(value);t.setTextSize(sp);t.setTextColor(0xff172d2d);return t;}
    Button button(String s,View.OnClickListener l){Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setOnClickListener(l);return b;}
    LinearLayout row(){LinearLayout r=new LinearLayout(this);r.setGravity(Gravity.CENTER_VERTICAL);return r;}
    void addEqual(LinearLayout r,View v){r.addView(v,new LinearLayout.LayoutParams(0,-2,1));}
    void setOptions(Spinner s,List<String> items){ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,items);s.setAdapter(a);}
    boolean allowed(String permission){return checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
    boolean fullAccess(){return Build.VERSION.SDK_INT>=33?allowed(Manifest.permission.READ_MEDIA_IMAGES):allowed(Manifest.permission.READ_EXTERNAL_STORAGE);}
    boolean hasAccess(){return fullAccess()||(Build.VERSION.SDK_INT>=34&&allowed(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED));}
    void updateAccess(){accessText.setText(fullAccess()?"Acceso a la galería compartida":hasAccess()?"Acceso parcial: solo fotos autorizadas":"Sin permiso de lectura");}
    void askAccess(){
        if(scanning||trashPending)return;
        if(Build.VERSION.SDK_INT>=34)requestPermissions(new String[]{Manifest.permission.READ_MEDIA_IMAGES,Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED},ACCESS);
        else if(Build.VERSION.SDK_INT>=33)requestPermissions(new String[]{Manifest.permission.READ_MEDIA_IMAGES},ACCESS);
        else requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE},ACCESS);
    }
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] results){
        super.onRequestPermissionsResult(code,p,results);updateAccess();selected.clear();if(hasAccess())inventory(false);else{all.clear();refresh();}
    }
    void startScan(){if(!hasAccess()){askAccess();return;}inventory(true);}
    void inventory(boolean analyze){
        if(scanning||trashPending)return;
        scanning=true;cancelled=false;selected.clear();scan.setEnabled(false);stop.setEnabled(analyze);trash.setEnabled(false);status.setText("Leyendo imágenes accesibles…");
        worker.execute(()->{
            ArrayList<Photo> fresh=new ArrayList<>();
            try(Cursor c=getContentResolver().query(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL),COLS,MediaStore.Images.Media.IS_TRASHED+"=0",null,MediaStore.Images.Media.DATE_MODIFIED+" DESC")){
                if(c==null)throw new IllegalStateException("Sin acceso al inventario");
                while(c.moveToNext()&&!destroyed){Photo p=new Photo(c);cache.read(p);fresh.add(p);}
                ui(()->{all.clear();all.addAll(fresh);updateFolders();refresh();});
                if(analyze)analyzeAll(fresh);
                ui(()->status.setText(cancelled?"Análisis pausado. Pulsa Analizar para continuar.":analyze?"Análisis terminado. Revisa antes de eliminar.":"Inventario actualizado. Pulsa Analizar."));
            }catch(Exception e){ui(()->{all.clear();refresh();status.setText("No se pudo leer la galería. Comprueba los permisos.");});}
            finally{ui(()->{scanning=false;scan.setEnabled(true);stop.setEnabled(false);refresh();});}
        });
    }
    void ui(Runnable r){runOnUiThread(()->{if(!destroyed)r.run();});}
    void updateFolders(){
        String old=Objects.toString(folder.getSelectedItem(),"Todas las carpetas");TreeSet<String> names=new TreeSet<>();for(Photo p:all)names.add(p.folder);
        ArrayList<String> options=new ArrayList<>();options.add("Todas las carpetas");options.addAll(names);updatingFolders=true;setOptions(folder,options);folder.setSelection(Math.max(0,options.indexOf(old)));updatingFolders=false;
    }
    boolean locked(Photo p){
        long cutoff=System.currentTimeMillis()-age*DAYS;
        return p.favorite||Rules.personalFolder(p.folder)||prefs.getBoolean("keep:"+p.key,false)||(age>0&&(p.created<=0||p.created>=cutoff))||p.kind==Rules.PROTECTED||p.kind==Rules.PENDING||p.trashed;
    }
    int effective(Photo p){if(p.kind==Rules.PENDING&&!p.favorite&&!Rules.personalFolder(p.folder)&&!prefs.getBoolean("keep:"+p.key,false))return Rules.PENDING;return locked(p)?Rules.PROTECTED:p.kind;}
    void analyzeAll(ArrayList<Photo> fresh){
        TextRecognizer ocr=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        FaceDetector face=FaceDetection.getClient(new FaceDetectorOptions.Builder().setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST).build());
        ImageLabeler labels=ImageLabeling.getClient(new ImageLabelerOptions.Builder().setConfidenceThreshold(0.35f).build());
        BarcodeScanner qr=BarcodeScanning.getClient();
        int i=0;
        try{
            for(Photo p:fresh){
                if(cancelled||destroyed)break;
                if(p.kind==Rules.PENDING&&!p.favorite&&!Rules.personalFolder(p.folder)&&!prefs.getBoolean("keep:"+p.key,false)){
                    Bitmap bitmap=null;
                    try{
                        bitmap=ImageDecoder.decodeBitmap(ImageDecoder.createSource(getContentResolver(),p.uri),(decoder,info,src)->{
                            int w=info.getSize().getWidth(),h=info.getSize().getHeight();float scale=Math.min(1f,1600f/Math.max(w,h));
                            decoder.setTargetSize(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                        });
                        InputImage input=InputImage.fromBitmap(bitmap,0);
                        com.google.mlkit.vision.text.Text found=Tasks.await(ocr.process(input),35,TimeUnit.SECONDS);
                        String t=found.getText().trim();int words=t.isEmpty()?0:t.split("\\s+").length,lines=0;
                        for(com.google.mlkit.vision.text.Text.TextBlock b:found.getTextBlocks())lines+=b.getLines().size();
                        boolean person=!Tasks.await(face.process(input),35,TimeUnit.SECONDS).isEmpty(), doc=false;
                        for(com.google.mlkit.vision.label.ImageLabel label:Tasks.await(labels.process(input),35,TimeUnit.SECONDS)){
                            person|=PERSONAL.matcher(label.getText()).matches();
                            doc|=DOC.matcher(label.getText()).matches()&&label.getConfidence()>=0.65f;
                        }
                        boolean code=!Tasks.await(qr.process(input),35,TimeUnit.SECONDS).isEmpty();
                        boolean important=Rules.important(t+" "+p.name);
                        boolean screen=Rules.screenshot(p.folder,p.name);
                        int kind;String reason;
                        if(person){kind=Rules.PROTECTED;reason="Posible persona, paisaje, animal u otro contenido personal";}
                        else if(important||code){kind=Rules.REVIEW;reason="Documento posiblemente importante o código detectado";}
                        else if(Rules.eligible(words,lines,screen,doc,false,false,false)){kind=Rules.CANDIDATE;reason="OCR: "+words+" palabras, "+lines+" líneas; aspecto de captura o documento";}
                        else if(words>=10){kind=Rules.REVIEW;reason="OCR: "+words+" palabras; contenido ambiguo";}
                        else {kind=Rules.PROTECTED;reason="Sin texto relevante; se conserva";}
                        final int k=kind;final String why=reason;
                        cache.write(p,k,why);ui(()->{p.kind=k;p.reason=why;});
                    }catch(Exception ex){ui(()->{p.kind=Rules.PROTECTED;p.reason="No se pudo analizar de forma segura; reintentar en próximo inicio";});}
                    finally{if(bitmap!=null)bitmap.recycle();}
                }
                final int progress=++i;if(progress%12==0||progress==fresh.size())ui(()->{status.setText("Analizadas "+progress+" / "+fresh.size());refresh();});
            }
        }finally{ocr.close();face.close();labels.close();qr.close();}
    }
    String label(Photo p){int k=effective(p);return k==Rules.CANDIDATE?"Candidata":k==Rules.REVIEW?"Revisión":k==Rules.PROTECTED?"Protegida":"Pendiente";}
    void refresh(){
        if(adapter==null)return;
        String f=Objects.toString(folder.getSelectedItem(),"Todas las carpetas");int filter=category.getSelectedItemPosition();
        shown.clear();int candidates=0,review=0,protectedCount=0;long bytes=0;
        Set<String> visible=new HashSet<>();
        for(Photo p:all){
            int k=effective(p);if(k==Rules.CANDIDATE)candidates++;if(k==Rules.REVIEW)review++;if(k==Rules.PROTECTED)protectedCount++;
            boolean matches=filter==4||filter<0||(filter==0&&k==Rules.CANDIDATE)||(filter==1&&k==Rules.REVIEW)||(filter==2&&k==Rules.PROTECTED)||(filter==3&&k==Rules.PENDING);
            if((f.equals("Todas las carpetas")||f.equals(p.folder))&&matches){shown.add(p);visible.add(p.key);if(selected.contains(p.key)&&!locked(p))bytes+=p.size;}
        }
        selected.retainAll(visible);selected.removeIf(key->{for(Photo p:shown)if(p.key.equals(key))return locked(p);return true;});
        totals.setText(all.size()+" imágenes · "+candidates+" candidatas · "+review+" revisión · "+protectedCount+" protegidas\n"+selected.size()+" seleccionadas · "+android.text.format.Formatter.formatFileSize(this,bytes));
        adapter.notifyDataSetChanged();trash.setEnabled(!selected.isEmpty()&&!scanning&&!trashPending);selectAll.setEnabled(!scanning&&!trashPending);
    }
    void detail(Photo p){
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(dp(12),dp(8),dp(12),dp(8));
        ImageView iv=new ImageView(this);iv.setScaleType(ImageView.ScaleType.FIT_CENTER);box.addView(iv,new LinearLayout.LayoutParams(-1,dp(360)));
        thumbs.execute(()->{try{Bitmap b=getContentResolver().loadThumbnail(p.uri,new Size(1000,1000),null);ui(()->iv.setImageBitmap(b));}catch(Exception ignored){}});
        box.addView(text(p.folder+"\n"+p.name+"\n"+label(p)+" · "+p.reason,14));
        AlertDialog.Builder d=new AlertDialog.Builder(this).setTitle("Revisar imagen").setView(box).setNegativeButton("Cerrar",null);
        if(!locked(p))d.setPositiveButton(selected.contains(p.key)?"Deseleccionar":"Marcar para papelera",(x,y)->{if(!selected.remove(p.key))selected.add(p.key);refresh();});
        d.setNeutralButton(prefs.getBoolean("keep:"+p.key,false)?"Quitar protección manual":"Conservar y proteger",(x,y)->{
            boolean old=prefs.getBoolean("keep:"+p.key,false);
            if(old)new AlertDialog.Builder(this).setTitle("¿Retirar protección manual?").setNegativeButton("Cancelar",null).setPositiveButton("Retirar",(a,b)->{prefs.edit().remove("keep:"+p.key).apply();refresh();}).show();
            else{prefs.edit().putBoolean("keep:"+p.key,true).apply();selected.remove(p.key);refresh();}
        });d.show();
    }
    void confirmTrash(){
        ArrayList<Photo> batch=new ArrayList<>();long bytes=0;for(Photo p:shown)if(selected.contains(p.key)&&!locked(p)){batch.add(p);bytes+=p.size;}
        if(batch.isEmpty()||scanning)return;
        if(batch.size()>200){new AlertDialog.Builder(this).setMessage("Por seguridad, revisa y selecciona hasta 200 imágenes cada vez.").setPositiveButton("Entendido",null).show();return;}
        LinearLayout summary=new LinearLayout(this);summary.setOrientation(LinearLayout.VERTICAL);
        summary.setPadding(dp(12),dp(8),dp(12),dp(8));
        summary.addView(text(batch.size()+" imágenes · "+android.text.format.Formatter.formatFileSize(this,bytes)+"\n"+(simulation.isChecked()?"Simulación: ningún archivo se modificará.":"Android pedirá una segunda confirmación. El espacio puede no liberarse hasta vaciar la papelera."),15));
        GridView preview=new GridView(this);preview.setNumColumns(4);preview.setAdapter(new GalleryAdapter(batch,false));summary.addView(preview,new LinearLayout.LayoutParams(-1,dp(320)));
        new AlertDialog.Builder(this).setTitle("Comprueba todas las miniaturas").setView(summary)
            .setNegativeButton("Volver",null).setPositiveButton(simulation.isChecked()?"Simular":"Enviar a papelera",(d,w)->{
                if(simulation.isChecked()){selected.clear();refresh();status.setText("Simulación completada; ningún archivo modificado.");}else validateAndTrash(batch);
            }).show();
    }
    void validateAndTrash(ArrayList<Photo> batch){
        trashPending=true;refresh();worker.execute(()->{
            ArrayList<Photo> safe=new ArrayList<>();
            try{
                for(Photo p:batch){
                    if(locked(p))continue;
                    try(Cursor c=getContentResolver().query(p.uri,COLS,null,null,null)){
                        if(c!=null&&c.moveToFirst()){Photo now=new Photo(c);if(now.key.equals(p.key)&&!now.favorite&&!now.trashed)safe.add(p);}
                    }catch(Exception ignored){}
                }
                ui(()->{
                    if(safe.size()!=batch.size()){trashPending=false;selected.clear();refresh();status.setText("Algunos archivos cambiaron o no son accesibles. Se canceló toda la operación.");return;}
                    ArrayList<Uri> uris=new ArrayList<>();requested.clear();requested.addAll(safe);for(Photo p:safe)uris.add(p.uri);
                    try{startIntentSenderForResult(MediaStore.createTrashRequest(getContentResolver(),uris,true).getIntentSender(),TRASH,null,0,0,0);}
                    catch(Exception ex){trashPending=false;requested.clear();refresh();status.setText("Android no permitió enviar a la papelera; no se ha intentado borrar directamente.");}
                });
            }catch(Exception ex){ui(()->{trashPending=false;refresh();status.setText("Operación cancelada por seguridad.");});}
        });
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==TRASH){trashPending=false;requested.clear();selected.clear();if(result==RESULT_OK){status.setText("Solicitud de papelera aceptada. Actualizando inventario…");inventory(false);}else{status.setText("Operación cancelada.");refresh();}}
    }
    final class GalleryAdapter extends BaseAdapter {
        final List<Photo> source;final boolean interactive;
        GalleryAdapter(){this(shown,true);}
        GalleryAdapter(List<Photo> photos,boolean choose){source=photos;interactive=choose;}
        @Override public int getCount(){return source.size();}
        @Override public Object getItem(int i){return source.get(i);}
        @Override public long getItemId(int i){return i;}
        @Override public View getView(int pos,View recycled,android.view.ViewGroup parent){
            Photo p=source.get(pos);
            LinearLayout tile=new LinearLayout(MainActivity.this);tile.setOrientation(LinearLayout.VERTICAL);tile.setBackgroundColor(selected.contains(p.key)?0xffc7e9df:Color.WHITE);
            ImageView image=new ImageView(MainActivity.this);image.setScaleType(ImageView.ScaleType.CENTER_CROP);image.setBackgroundColor(0xffdce6e6);
            tile.addView(image,new LinearLayout.LayoutParams(-1,dp(105)));
            image.setTag(p.key);
            Bitmap thumb=images.get(p.key);if(thumb!=null)image.setImageBitmap(thumb);
            else thumbs.execute(()->{try{Bitmap b=getContentResolver().loadThumbnail(p.uri,new Size(240,240),null);images.put(p.key,b);ui(()->{if(p.key.equals(image.getTag()))image.setImageBitmap(b);});}catch(Exception ignored){}});
            TextView title=text(label(p),12);title.setMaxLines(1);title.setEllipsize(TextUtils.TruncateAt.END);tile.addView(title);
            if(interactive){
                CheckBox mark=new CheckBox(MainActivity.this);mark.setText("Marcar");mark.setTextSize(12);mark.setEnabled(!locked(p)&&!scanning&&!trashPending);
                mark.setChecked(selected.contains(p.key));mark.setOnCheckedChangeListener((v,on)->{if(on&&!locked(p))selected.add(p.key);else selected.remove(p.key);refresh();});
                tile.addView(mark);image.setOnClickListener(v->detail(p));title.setOnClickListener(v->detail(p));
            }
            return tile;
        }
    }
    @Override protected void onDestroy(){destroyed=true;cancelled=true;worker.shutdown();thumbs.shutdownNow();super.onDestroy();}
}