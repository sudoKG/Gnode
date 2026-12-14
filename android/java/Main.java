package org.gnode.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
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
    private boolean ready,visible;
    private static boolean serving;
    private String invite;
    private PermissionRequest pending;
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
        if(ready)Engine.post("{\"op\":\"refresh\"}");
    }
    @Override public void onPause(){
        visible=false;
        if(ready)web.evaluateJavascript("window.stopScan?.()",null);
        super.onPause();
    }
    @Override public void onStop(){
        if(ready)web.evaluateJavascript("window.endCall?.()",null);
        super.onStop();
    }
    @Override public void onDestroy(){
        if(pending!=null){pending.deny();pending=null;}
        Engine.post("{\"op\":\"leaveCalls\"}");
        ready=false;
        Engine.detach(this);
        web.destroy();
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
    private final class Bridge {
        @JavascriptInterface public void send(String json){Engine.post(json);}
        @JavascriptInterface public void copy(String link){
            if(link!=null&&link.matches("gnode://join/[A-Za-z0-9_-]{1,4080}"))
                getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("gnode invite",link));
        }
        @JavascriptInterface public void hosting(boolean on){
            runOnUiThread(()->{
                if(on==serving||isDestroyed()||(on&&!visible))return;
                Intent service=new Intent(Main.this,Hosting.class);
                if(on){
                    try {startForegroundService(service);}
                    catch(RuntimeException e){
                        deliver("{\"notice\":\"Keep the app open. Background hosting unavailable.\"}");
                        return;
                    }
                    if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED
                        && !getPreferences(0).getBoolean("asked",false)){
                        getPreferences(0).edit().putBoolean("asked",true).apply();
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},11);
                    }
                } else stopService(service);
                serving=on;
            });
        }
    }
}
