package org.gnode.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import java.io.*;
import java.util.*;
import org.json.JSONObject;

public final class Main extends Activity {
    private WebView web;
    private boolean ready,calling,protectedCall;
    private volatile boolean sharing;
    private boolean waitingForShare;
    private void stopSharing(){
        sharing=false;waitingForShare=false;stopService(new Intent(this,ScreenService.class));
    }
    volatile boolean visible;
    private String invite;
    private PermissionRequest pending;
    private volatile File exportParts;
    private String exportId;
    private int nextPart;
    private volatile boolean pickingFile;
    private ValueCallback<Uri[]> photoChoice;
    private static final String ROOT="https://gnode.invalid/";
    private static final Map<String,String> ASSETS = new HashMap<>();
    static {
        ASSETS.put("index.html","text/html");
        ASSETS.put("app.css","text/css");
        ASSETS.put("app.js","application/javascript");
        ASSETS.put("mark.svg","image/svg+xml");
        ASSETS.put("inter.woff2","font/woff2");
        ASSETS.put("manrope.woff2","font/woff2");
    }
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        File[] stale=getCacheDir().listFiles((parent,name)->name.startsWith("gnode-transfer-")&&name.endsWith(".part"));
        if(stale!=null)for(File f:stale)if(f.lastModified()<System.currentTimeMillis()-86400000L)f.delete();
        Engine.attach(this);
        getWindow().setStatusBarColor(Color.rgb(15,18,25));
        getWindow().setNavigationBarColor(Color.rgb(15,18,25));
        if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        web=new WebView(this);
        web.setBackgroundColor(Color.rgb(15,18,25));
        android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(15,18,25));
        frame.addView(web);
        if(Build.VERSION.SDK_INT>=30)frame.setOnApplyWindowInsetsListener((v,insets)->{
            android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|
                WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
            v.setPadding(i.left,i.top,i.right,i.bottom);
            return WindowInsets.CONSUMED;
        });
        WebSettings settings=web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setBlockNetworkLoads(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(),"Phone");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String url=r.getUrl().toString();
                if(url.startsWith(ROOT)){
                    String file=url.substring(ROOT.length());
                    if(ASSETS.containsKey(file))try {
                        return new WebResourceResponse(ASSETS.get(file),null,getAssets().open(file));
                    }catch(IOException ignored){}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
            @Override public void onPageFinished(WebView v,String url){
                if(!url.equals(ROOT+"index.html"))return;
                ready=true;
                Engine.post("{\"op\":\"refresh\"}");
                transferInvite();
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d){
                ready=false;
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if(!visible || !(ROOT+"index.html").equals(web.getUrl()) || photoChoice!=null)return false;
                boolean video=false, audio=false, gif=false, any=params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE;
                for(String type:params.getAcceptTypes()){
                    if(type.startsWith("audio/"))audio=true;
                    if(type.startsWith("video/"))video=true;
                    if(type.contains("image/gif"))gif=true;
                }
                String[] allowed=audio ? new String[]{"audio/mpeg","audio/wav","audio/x-wav","audio/ogg","audio/webm"}
                    : gif ? new String[]{"image/jpeg","image/png","image/webp","image/gif"}
                    : new String[]{"image/jpeg","image/png","image/webp"};
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(audio ? "audio/*" : "image/*").putExtra(Intent.EXTRA_MIME_TYPES,allowed);
                if(video && !any)pick.setType("video/*").removeExtra(Intent.EXTRA_MIME_TYPES);
                if(any)pick.setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true).removeExtra(Intent.EXTRA_MIME_TYPES);
                photoChoice=callback;
                try { startActivityForResult(pick,12); }
                catch(ActivityNotFoundException e){photoChoice=null;callback.onReceiveValue(null);}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest p){
                if(!visible || pending!=null || !"https://gnode.invalid".equals(p.getOrigin().toString().replaceFirst("/$",""))
                   || p.getResources().length!=1){
                    p.deny();return;
                }
                String resource=p.getResources()[0];
                String permission;
                if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource))permission=Manifest.permission.CAMERA;
                else if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource))permission=Manifest.permission.RECORD_AUDIO;
                else {p.deny();return;}
                if(checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED)
                    p.grant(p.getResources());
                else {
                    pending=p;
                    requestPermissions(new String[]{permission},10);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest p){
                if(pending==p)pending=null;
            }
        });
        setContentView(frame);
        receive(getIntent());
        web.loadUrl(ROOT+"index.html");
    }
    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if(code==83){
            boolean allowed=waitingForShare&&calling&&ready&&data!=null&&result==RESULT_OK;
            waitingForShare=false;
            if(allowed)try{
                sharing=true;
                startForegroundService(new Intent(this,ScreenService.class).putExtra("grant",data));
            }catch(RuntimeException ex){stopSharing();allowed=false;}
            if(ready) web.evaluateJavascript("window.gnodeProjection?.("+allowed+")",null);
            return;
        }
        if(code==82){
            final File chunks=exportParts;
            exportParts=null; pickingFile=false;
            if(chunks!=null && result==RESULT_OK && data!=null && data.getData()!=null){
                final Uri target=data.getData();
                new Thread(()->{
                    try(InputStream in=new FileInputStream(chunks);OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                        byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                    }catch(Exception ex){runOnUiThread(()->android.widget.Toast.makeText(this,"File save failed",android.widget.Toast.LENGTH_LONG).show());}finally{chunks.delete();}
                }).start();
            }else if(chunks!=null)chunks.delete();
            return;
        }
        if(RecoveryFiles.result(this,code,result,data)) return;
        Update.resume(this,code);
        if(code!=12 || photoChoice==null)return;
        ValueCallback<Uri[]> callback=photoChoice;
        photoChoice=null;
        if(result==RESULT_OK && data!=null && data.getClipData()!=null){
            ClipData clip=data.getClipData();
            ArrayList<Uri> selected=new ArrayList<>();
            for(int i=0;i<Math.min(10,clip.getItemCount());i++){
                Uri u=clip.getItemAt(i).getUri();
                if(u!=null&&"content".equals(u.getScheme()))selected.add(u);
            }
            callback.onReceiveValue(selected.toArray(new Uri[0]));return;
        }
        Uri uri=result==RESULT_OK && data!=null ? data.getData() : null;
        callback.onReceiveValue(uri!=null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        if(code==10&&pending!=null){
            PermissionRequest p=pending;
            pending=null;
            if(results.length==1&&results[0]==PackageManager.PERMISSION_GRANTED)p.grant(p.getResources());
            else p.deny();
        }
    }
    void receive(Intent i){
        String link=i.getDataString();
        if(link!=null&&link.length()<4096&&link.matches("gnode://join/[a-zA-Z0-9_-]+/?")){
            invite=link;
            i.setData(null);
            transferInvite();
        }
    }
    void transferInvite(){
        if(ready&&invite!=null){
            deliver("{\"link\":"+JSONObject.quote(invite)+"}");
            invite=null;
        }
    }
    @Override public void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);receive(i);}
    @Override public void onResume(){
        super.onResume();
        visible=true;
        Hosting.resume(this);
        Engine.post("{\"op\":\"background\",\"on\":false}");
        if(calling)protectCall();
        if(ready)Engine.post("{\"op\":\"refresh\"}");
    }
    @Override public void onPause(){
        visible=false;
        if(ready)web.evaluateJavascript("window.stopScan?.();window.dispatchEvent(new Event('recovery-hide'))",null);
        super.onPause();
    }
    @Override public void onStop(){
        if(ready)web.evaluateJavascript("window.dispatchEvent(new Event('background'))",null);
        if(calling&&!protectedCall)Engine.hangUp();
        Engine.post("{\"op\":\"background\",\"on\":true}");
        super.onStop();
    }
    @Override public void onDestroy(){
        stopCallService();
        if(exportParts!=null){exportParts.delete();exportParts=null;}
        if(photoChoice!=null){photoChoice.onReceiveValue(null);photoChoice=null;}
        if(pending!=null){pending.deny();pending=null;}
        Engine.post("{\"op\":\"leaveCalls\"}");
        ready=false;
        Engine.detach(this);
        closeYoutube();
        web.destroy();
        RecoveryFiles.detach(this);
        super.onDestroy();
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("window.goBack?.()",
            result->{if(!"true".equals(result))moveTaskToBack(true);});
    }
    void deliver(String data){
        runOnUiThread(()->{
            if(!ready||isDestroyed())return;
            web.evaluateJavascript("window.receive?.(JSON.parse("+JSONObject.quote(data)+"))",null);
        });
    }
    void askNotifications(){
        if(visible&&pending==null&&Build.VERSION.SDK_INT>=33
            &&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED
            &&!getPreferences(0).getBoolean("asked",false)){
            getPreferences(0).edit().putBoolean("asked",true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},11);
        }
    }
    private void protectCall(){
        if(!visible||protectedCall)return;
        try {
            startForegroundService(new Intent(this,CallService.class));
            protectedCall=true;
        } catch(RuntimeException e){
            deliver("{\"notice\":\"Background audio unavailable. Keep gnode open for this call.\"}");
        }
    }
    private void stopCallService(){
        stopSharing();
        calling=false;
        protectedCall=false;
        stopService(new Intent(this,CallService.class));
    }
    // YouTube runs in a separate browser surface, never the account WebView.
    // Do not attach Phone or any other JavascriptInterface to this view.
    private WebView youtubeView;
    private void closeYoutube(){
        if(youtubeView==null)return;
        ((android.view.ViewGroup)web.getParent()).removeView(youtubeView);
        youtubeView.destroy();
        youtubeView=null;
    }
    private void player(String payload,int x,int y,int width,int height,boolean hidden){
        if(payload.isEmpty()){closeYoutube();return;}
        if(!ready||isDestroyed()||payload.length()>256)return;
        if(youtubeView==null){
            try(InputStream in=getAssets().open("youtube.html")){
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                byte[] buffer=new byte[4096];
                for(int n;(n=in.read(buffer))!=-1;)bytes.write(buffer,0,n);
                youtubeView=new WebView(this);
                WebSettings settings=youtubeView.getSettings();
                settings.setJavaScriptEnabled(true);
                settings.setDomStorageEnabled(true);
                settings.setAllowContentAccess(false);
                settings.setAllowFileAccess(false);
                settings.setMediaPlaybackRequiresUserGesture(true);
                youtubeView.setWebViewClient(new WebViewClient(){
                    @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                        return r.isForMainFrame()||!"https".equals(r.getUrl().getScheme());
                    }
                });
                ((android.view.ViewGroup)web.getParent()).addView(youtubeView);
                youtubeView.loadDataWithBaseURL("https://org.gnode.mobile/",bytes.toString("UTF-8"),"text/html","UTF-8",null);
            }catch(IOException err){closeYoutube();return;}
        }
        WebView view=youtubeView;
        view.setVisibility(hidden||!visible?View.INVISIBLE:View.VISIBLE);
        android.widget.FrameLayout.LayoutParams params=new android.widget.FrameLayout.LayoutParams(
          Math.min(web.getWidth(),Math.max(1,width)),Math.min(web.getHeight(),Math.max(1,height)));
        params.leftMargin=Math.max(0,x);
        params.topMargin=Math.max(0,y);
        view.setLayoutParams(params);
        view.evaluateJavascript("typeof control==='function'?control(JSON.parse("+JSONObject.quote(payload)+")):null",value->{
            if(view!=youtubeView||value==null||value.length()>1024||!value.startsWith("{")||!ready)return;
            web.evaluateJavascript("window.gnodeYoutubeUpdate?.(JSON.parse("+JSONObject.quote(value)+"))",null);
        });
    }

    private final class Bridge {
        @JavascriptInterface public void youtube(String payload,int x,int y,int width,int height,boolean hidden){
            if(payload!=null)runOnUiThread(()->player(payload,x,y,width,height,hidden));
        }
        @JavascriptInterface public synchronized void cancelPart(String id){
            if(!pickingFile && exportParts!=null && id.equals(exportId)){
                exportParts.delete(); exportParts=null;
            }
        }
        @JavascriptInterface public synchronized boolean savePart(String name,int index,int count,String text,String id){
            if(!visible||pickingFile||count<1||count>8192||index<0||index>=count||text.length()>349528)return false;
            try{
                if(index==0){
                    if(exportParts!=null)return false;
                    exportParts=File.createTempFile("gnode-transfer-",".part",getCacheDir());
                    exportId=id;nextPart=0;
                }
                if(exportParts==null||!id.equals(exportId)||nextPart!=index)return false;
                try(FileOutputStream out=new FileOutputStream(exportParts,true)){
                    out.write(android.util.Base64.decode(text,android.util.Base64.DEFAULT));
                }
                nextPart++;
                if(nextPart==count){
                    pickingFile=true;
                    runOnUiThread(()->{
                        try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,name.replaceAll("[^a-zA-Z0-9 ._-]","_")),82);}
                        catch(ActivityNotFoundException e){pickingFile=false;cancelPart(id);}
                    });
                }
                return true;
            }catch(Exception e){cancelPart(id);return false;}
        }
        @JavascriptInterface public void openImage(String url){
            if(url!=null && url.matches("http://127\\.0\\.0\\.1:[0-9]{1,5}/[a-f0-9]{48}\\.(gif|webp|png|jpeg)"))
                openPage(Uri.parse(url));
        }
        @JavascriptInterface public void installUpdate(){
            runOnUiThread(()->{if(visible&&ready&&!calling)Update.start(Main.this);});
        }
        private void openPage(Uri page){
            runOnUiThread(()->{
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW,page));
                } catch(ActivityNotFoundException e) {
                    deliver("{\"notice\":\"No browser available.\"}");
                }
            });
        }
        @JavascriptInterface public void shareScreen(boolean start){
            runOnUiThread(()->{
                if(!start){stopSharing();return;}
                if(!visible||!calling||!ready||waitingForShare||sharing)return;
                waitingForShare=true;
                try{
                    startActivityForResult(getSystemService(android.media.projection.MediaProjectionManager.class).createScreenCaptureIntent(),83);
                }catch(RuntimeException ex){waitingForShare=false;web.evaluateJavascript("window.gnodeProjection?.(false)",null);}
            });
        }
        @JavascriptInterface public String screenFrame(){
            if(!sharing||!ScreenService.active)return null;
            String current=ScreenService.take();return current==null?"":current;
        }
        @JavascriptInterface public void notifications(){runOnUiThread(Main.this::askNotifications);}
        @JavascriptInterface public void calling(boolean on){
            runOnUiThread(()->{
                if(isDestroyed()||!ready)return;
                calling=on;
                if(on)protectCall();
                else stopCallService();
            });
        }
        @JavascriptInterface public void send(String json){
            try {
                if(json.indexOf('\n')<0 && !"fileResult".equals(new JSONObject(json).optString("op"))) Engine.post(json);
            } catch(Exception ignored) {}
        }
        @JavascriptInterface public void secureRecovery(boolean on) {
            runOnUiThread(() -> {
                int flag=android.view.WindowManager.LayoutParams.FLAG_SECURE;
                if(on){stopSharing();getWindow().addFlags(flag);}
                else getWindow().clearFlags(flag);
            });
        }
        @JavascriptInterface public void copy(String link){
            if(link!=null&&link.matches("[A-Za-z0-9_-]{43}"))
                getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("gnode public key",link));
            if(link!=null&&link.matches("gnode://join/[A-Za-z0-9_-]{1,4080}"))
                getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("gnode invite",link));
            if(link!=null&&link.matches("gnode://device/[A-Za-z0-9_-]{1,2048}"))
                copyMessage(link);
        }
        @JavascriptInterface public boolean copyMessage(String text){
            if(text==null||text.isEmpty()||text.length()>8000)return false;
            try {
                ClipData clip=ClipData.newPlainText("gnode message",text);
                android.os.PersistableBundle extras=new android.os.PersistableBundle();
                extras.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE,true);
                clip.getDescription().setExtras(extras);
                getSystemService(ClipboardManager.class).setPrimaryClip(clip);
                return true;
            } catch(RuntimeException e){
                return false;
            }
        }
        @JavascriptInterface public void notificationSettings(){
            runOnUiThread(()->{
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));
                } catch (ActivityNotFoundException ignored) {}
            });
        }
    }
}
