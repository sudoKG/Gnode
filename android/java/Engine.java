package org.gnode.mobile;

import android.content.Context;
import android.os.ParcelFileDescriptor;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import java.io.*;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

// One embedded runtime for the lifetime of this process. The web UI never
// receives the local vault key, identity seed, raw network traffic or an IPC port.
final class Engine {
    private static native int start(String script, String root, String lib, int channel);
    private static final ExecutorService output = Executors.newSingleThreadExecutor();
    private static OutputStream pipe;
    private static boolean started;
    private static volatile String fatal;
    private static volatile Main screen;
    private static Context application;
    private static final String ALIAS = "gnode.vault.v1";

    private static byte[] key(Context ctx) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        AtomicFile wrapped = new AtomicFile(new File(ctx.getFilesDir(), "vault.key"));
        if (wrapped.getBaseFile().exists()) {
            byte[] blob = wrapped.readFully();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, ks.getKey(ALIAS,null),
                new GCMParameterSpec(128,blob,0,12));
            return cipher.doFinal(blob,12,blob.length-12);
        }
        if (new File(ctx.getFilesDir(),"vault").exists()) throw new IOException("Missing vault key");
        KeyGenerator gen = KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        SecretKey key = gen.generateKey();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key);
        byte[] plain = new byte[32];
        new SecureRandom().nextBytes(plain);
        FileOutputStream f = wrapped.startWrite();
        try {
            f.write(cipher.getIV());
            f.write(cipher.doFinal(plain));
            wrapped.finishWrite(f);
        } catch (Exception ex) {
            wrapped.failWrite(f);
            throw ex;
        }
        return plain;
    }

    static synchronized void attach(Main activity) {
        screen=activity;
        startRuntime(activity.getApplicationContext());
    }
    static Main foreground() {
        Main target=screen;
        return target!=null && target.visible && !target.isDestroyed() ? target : null;
    }
    static synchronized void startRuntime(Context ctx) {
        if (started) return;
        started=true;
        application=ctx;
        output.execute(() -> {
            try {
                System.loadLibrary("gnode");
                File entry = new File(ctx.getCodeCacheDir(),"engine.cjs");
                try (InputStream in=ctx.getAssets().open("engine.cjs");
                     OutputStream out=new FileOutputStream(entry)) {
                    byte[] b=new byte[32768];
                    for (int n;(n=in.read(b))>0;) out.write(b,0,n);
                }
                byte[] secret=key(ctx);
                ParcelFileDescriptor[] pair=ParcelFileDescriptor.createSocketPair();
                int fd=pair[1].detachFd();
                pipe=new ParcelFileDescriptor.AutoCloseOutputStream(pair[0]);
                InputStream input=new ParcelFileDescriptor.AutoCloseInputStream(
                    ParcelFileDescriptor.dup(pair[0].getFileDescriptor()));
                new Thread(() -> {
                    int status=start(entry.getAbsolutePath(),ctx.getFilesDir().getAbsolutePath(),
                        ctx.getApplicationInfo().nativeLibraryDir,fd);
                    fail("Chat service stopped ("+status+"). Reopen the app.");
                },"gnode-core").start();
                new Thread(() -> {
                    try (BufferedReader r=new BufferedReader(new InputStreamReader(input,"UTF-8"))) {
                        for(String line;(line=r.readLine())!=null;) {
                            if(line.startsWith("{\"service\":")){
                                JSONObject mode=new JSONObject(line).getJSONObject("service");
                                Hosting.configure(ctx,mode.optBoolean("serving"),mode.optBoolean("messaging"));
                                continue;
                            }
                            if(line.startsWith("{\"fatal\":")){
                                fatal=line;
                                Hosting.configure(ctx,false,false);
                            }
                            if (line.startsWith("{\"fileRequest\":")) {
                                RecoveryFiles.request(ctx, screen, new JSONObject(line).getJSONObject("fileRequest"));
                                continue;
                            }
                            Main target = screen;
                            if (line.startsWith("{\"alert\":") && (target == null || !target.visible)) {
                                try { messageAlert(ctx, new JSONObject(line)); }
                                catch (Exception ignored) {}
                            }
                            deliver(line);
                        }
                    } catch(Exception e) { fail("Chat connection lost. Reopen the app."); }
                },"gnode-reader").start();
                pipe.write(Base64.encode(secret,Base64.NO_WRAP));
                pipe.write(10);
                android.os.Handler power = new android.os.Handler(android.os.Looper.getMainLooper());
                watchNetwork(ctx, power);
                power.post(new Runnable(){ public void run(){
                    int level=ctx.getSystemService(android.os.BatteryManager.class).getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY);
                    boolean charging=ctx.getSystemService(android.os.BatteryManager.class).isCharging();
                    boolean saver=ctx.getSystemService(android.os.PowerManager.class).isPowerSaveMode();
                    Engine.post("{\"op\":\"power\",\"value\":"+level+",\"args\":{\"charging\":"+charging+",\"saver\":"+saver+"}}");
                    power.postDelayed(this,30000);
                }});
                Arrays.fill(secret,(byte)0);
            } catch(Throwable ex) {
                android.util.Log.e("Gnode","Engine startup",ex);
                fail("Could not open local storage or runtime. "+ex.getClass().getSimpleName());
            }
        });
    }
    // One callback per process, including when only the messaging service runs.
    private static void watchNetwork(Context ctx, android.os.Handler handler) {
        try {
            android.net.ConnectivityManager manager = ctx.getSystemService(android.net.ConnectivityManager.class);
            manager.registerDefaultNetworkCallback(new android.net.ConnectivityManager.NetworkCallback() {
                private android.net.Network current;
                private boolean validated;
                private final Runnable wake = () -> Engine.post("{\"op\":\"networkChanged\"}");
                private void schedule() {
                    handler.removeCallbacks(wake);
                    handler.postDelayed(wake, 650);
                }
                @Override public void onAvailable(android.net.Network network) {
                    current = network;
                    validated = false;
                    schedule();
                }
                @Override public void onLost(android.net.Network network) {
                    if (network.equals(current)) {
                        current = null;
                        handler.removeCallbacks(wake);
                        Engine.post("{\"op\":\"networkLost\"}");
                    }
                }
                @Override public void onCapabilitiesChanged(android.net.Network network, android.net.NetworkCapabilities caps) {
                    if (!network.equals(current)) return;
                    boolean usable = caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                    if (usable && !validated) schedule();
                    validated = usable;
                }
            });
        } catch (RuntimeException unavailable) {
            // Foreground wake and normal connection retries remain active.
        }
    }

    private static void messageAlert(Context ctx, JSONObject event) {
        android.app.NotificationManager nm = ctx.getSystemService(android.app.NotificationManager.class);
        if (!nm.areNotificationsEnabled()) return;
        android.app.NotificationChannel channel = new android.app.NotificationChannel("messages",
            "Chat messages", android.app.NotificationManager.IMPORTANCE_DEFAULT);
        channel.setSound(null, null);
        nm.createNotificationChannel(channel);
        android.app.PendingIntent open = android.app.PendingIntent.getActivity(ctx, 4,
            new android.content.Intent(ctx, Main.class), android.app.PendingIntent.FLAG_IMMUTABLE);
        String kind = event.optString("alert");
        String body = "direct".equals(kind) ? "New direct message" :
            "mention".equals(kind) ? "You were mentioned" : "New channel message";
        nm.notify(44, new android.app.Notification.Builder(ctx, "messages")
            .setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("Gnode")
            .setContentText(body).setContentIntent(open).setAutoCancel(true).build());
    }
    static void detach(Main activity) { if(screen==activity) screen=null; }
    static void hangUp() {
        post("{\"op\":\"leaveCalls\"}");
        deliver("{\"endCall\":true}");
    }
    private static void deliver(String line) {
        Main target=screen;
        if(target!=null)target.deliver(line);
    }
    private static void fail(String error) {
        fatal="{\"fatal\":"+JSONObject.quote(error)+"}";
        if(application!=null) Hosting.configure(application,false,false);
        deliver(fatal);
    }
    static void post(String payload) {
        if(payload==null||payload.length()>400000||payload.indexOf('\n')>=0)return;
        output.execute(()->{
            if(fatal!=null){deliver(fatal);return;}
            try { pipe.write((payload+"\n").getBytes("UTF-8")); }
            catch(Exception e) { fail("Chat engine unavailable. Restart gnode."); }
        });
    }
}
