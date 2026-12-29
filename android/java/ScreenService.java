package org.gnode.mobile;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.*;
import android.hardware.display.*;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

// One system consent, one projection and one virtual display per share.
// Keep at most one compressed frame. The WebView pulls only when ready.
public final class ScreenService extends Service {
    static final String STOP="org.gnode.mobile.STOP_SCREEN";
    static volatile boolean active;
    private static volatile String frame;
    private HandlerThread worker;
    private MediaProjection projection;
    private VirtualDisplay display;
    private ImageReader reader;
    private volatile boolean ended;
    private long last;
    static synchronized String take(){
        String current=frame;
        frame=null;
        return current;
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null||STOP.equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        if(projection!=null)return START_NOT_STICKY;
        try{
            String channel="gnode.share";
            getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(channel,"Screen sharing",NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop=PendingIntent.getService(this,7,new Intent(this,ScreenService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder notice=new Notification.Builder(this,channel)
                .setSmallIcon(android.R.drawable.ic_menu_view).setContentTitle("Gnode is sharing your screen")
                .setContentText("Tap to stop sharing").setContentIntent(stop).setOngoing(true)
                .addAction(new Notification.Action.Builder(null,"Stop sharing",stop).build());
            if(Build.VERSION.SDK_INT>=31)notice.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
            if(Build.VERSION.SDK_INT>=29)startForeground(43,notice.build(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            else startForeground(43,notice.build());
            Intent grant=intent.getParcelableExtra("grant");
            projection=getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK,grant);
            projection.registerCallback(new MediaProjection.Callback(){
                @Override public void onStop(){stopSelf();}
            },new Handler(Looper.getMainLooper()));
            android.util.DisplayMetrics m=getResources().getDisplayMetrics();
            float scale=Math.min(1f,960f/Math.max(m.widthPixels,m.heightPixels));
            int w=Math.max(2,Math.round(m.widthPixels*scale/2)*2),h=Math.max(2,Math.round(m.heightPixels*scale/2)*2);
            worker=new HandlerThread("gnode-screen");
            worker.start();
            reader=ImageReader.newInstance(w,h,PixelFormat.RGBA_8888,3);
            reader.setOnImageAvailableListener(r->{
                try(Image image=r.acquireLatestImage()){
                    long now=SystemClock.elapsedRealtime();
                    if(image==null||ended||frame!=null||now-last<125)return;
                    last=now;
                    Image.Plane p=image.getPlanes()[0];
                    int stride=p.getRowStride(),row=w*4;
                    ByteBuffer input=p.getBuffer(),pixels=ByteBuffer.allocate(row*h);
                    for(int i=0;i<h;i++){
                        input.limit(i*stride+row);input.position(i*stride);pixels.put(input);
                    }
                    pixels.rewind();
                    Bitmap bitmap=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
                    bitmap.copyPixelsFromBuffer(pixels);
                    ByteArrayOutputStream jpeg=new ByteArrayOutputStream();
                    bitmap.compress(Bitmap.CompressFormat.JPEG,72,jpeg);
                    bitmap.recycle();
                    synchronized(ScreenService.class){
                        if(!ended)frame=Base64.encodeToString(jpeg.toByteArray(),Base64.NO_WRAP);
                    }
                }catch(RuntimeException ex){if(!ended)stopSelf();}
            },new Handler(worker.getLooper()));
            display=projection.createVirtualDisplay("Gnode",w,h,m.densityDpi,DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,reader.getSurface(),null,null);
            if(display==null)throw new IllegalStateException();
            active=true;
        }catch(RuntimeException ex){stopSelf();}
        return START_NOT_STICKY;
    }
    @Override public void onDestroy(){
        ended=true;
        active=false;
        synchronized(ScreenService.class){frame=null;}
        if(display!=null)display.release();
        if(reader!=null)reader.close();
        if(worker!=null)worker.quitSafely();
        if(projection!=null)projection.stop();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i){return null;}
}
