package org.gnode.mobile;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

// One foreground notification for phone hosting and optional peer messaging.
// Only the app's visible activity can start it. A sticky restart reopens the
// same encrypted vault and lets the engine restore its actual account settings.
public final class Hosting extends Service {
    private static final String CHANNEL="community", STOP="org.gnode.mobile.STOP_MESSAGING";
    private static final Handler main=new Handler(Looper.getMainLooper());
    private static final int HOST=1, CHAT=2;
    private static int wanted=-1;
    private static Hosting current;
    private static boolean starting;
    private int displayed;

    static void configure(Context ctx, boolean hosting, boolean messaging) {
        main.post(()->{
            wanted=(hosting?HOST:0)|(messaging?CHAT:0);
            ctx.getSharedPreferences("service",MODE_PRIVATE).edit().putBoolean("keep",messaging).apply();
            resume(Engine.foreground());
        });
    }
    static void resume(Main activity) {
        if(wanted<0)return;
        if(current!=null){
            if(wanted==0)current.stopSelf();
            else if (current.displayed!=wanted) {
                // Refresh START_STICKY when an existing host opts in or out.
                try {
                    current.startService(new Intent(current,Hosting.class));
                } catch(RuntimeException e) {
                    current.display(wanted);
                }
            }
        } else if(wanted!=0 && !starting && activity!=null){
            try {
                starting=true;
                activity.startForegroundService(new Intent(activity,Hosting.class));
                activity.askNotifications();
            } catch(RuntimeException e){
                starting=false;
                activity.deliver("{\"notice\":\"Android could not start background messaging. Keep Gnode open and check app restrictions.\"}");
            }
        }
    }

    private void display(int mode) {
        NotificationManager nm=getSystemService(NotificationManager.class);
        NotificationChannel channel=new NotificationChannel(CHANNEL,
            "Background connection",NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Main.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        boolean hosting=(mode&HOST)!=0, messaging=(mode&CHAT)!=0;
        String title=hosting?(messaging?"Gnode messaging and hosting":"Gnode hosting is on"):"Gnode background messaging";
        int statusIcon=getResources().getIdentifier(hosting?"ic_hosting":"ic_connected","drawable",getPackageName());
        Notification.Builder n=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(statusIcon!=0?statusIcon:android.R.drawable.stat_notify_sync)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setShowWhen(false)
            .setContentTitle(title)
            .setContentText(hosting?"Tap to manage this phone’s shared Networks.":"Listening for messages. Tap to open Gnode.")
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE);
        if(messaging){
            PendingIntent stop=PendingIntent.getService(this,12,
                new Intent(this,Hosting.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
            n.addAction(new Notification.Action.Builder(null,hosting?"Hosting only":"Turn off",stop).build());
        }
        if(Build.VERSION.SDK_INT>=31)n.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        startForeground(41,n.build());
        displayed=mode;
    }
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        starting=false;
        current=this;
        boolean restarting=wanted<0;
        if(restarting) wanted=getSharedPreferences("service",MODE_PRIVATE).getBoolean("keep",false)?CHAT:0;
        if(wanted==0){
            stopSelf();
            return START_NOT_STICKY;
        }
        display(wanted);
        if(restarting){
            Engine.startRuntime(getApplicationContext());
            if(Engine.foreground()==null)Engine.post("{\"op\":\"background\",\"on\":true}");
        }
        if(intent!=null && STOP.equals(intent.getAction())){
            Engine.post("{\"op\":\"stopMessaging\"}");
        }
        return (wanted&CHAT)!=0 ? START_STICKY : START_NOT_STICKY;
    }
    @Override public void onDestroy(){
        if(current==this)current=null;
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){ return null; }
}
