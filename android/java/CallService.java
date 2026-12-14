package org.gnode.mobile;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.*;
import android.os.*;

public final class CallService extends Service {
    private static final String CHANNEL="calls";
    private static final String END="org.gnode.mobile.END_CALL";
    private PowerManager.WakeLock wake;
    private AudioFocusRequest focus;

    @Override public int onStartCommand(Intent intent,int flags,int id) {
        if(intent==null||END.equals(intent.getAction())){
            Engine.hangUp();
            stopSelf(id);
            return START_NOT_STICKY;
        }
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,
            "Ongoing calls",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,1,new Intent(this,Main.class),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent end=PendingIntent.getService(this,2,new Intent(this,CallService.class).setAction(END),
            PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder builder=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_phone_call)
            .setContentTitle("gnode call in progress").setContentText("Tap to return to your call")
            .setContentIntent(open).setCategory(Notification.CATEGORY_CALL)
            .setOngoing(true).setUsesChronometer(true)
            .addAction(new Notification.Action.Builder(null,"Hang up",end).build());
        if(Build.VERSION.SDK_INT>=31)builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        try {
            if(Build.VERSION.SDK_INT>=30)startForeground(42,builder.build(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(42,builder.build());
        } catch(RuntimeException e){
            Engine.hangUp();
            stopSelf(id);
            return START_NOT_STICKY;
        }
        if(wake==null){
            wake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"gnode:call");
            wake.acquire();
            AudioManager manager=getSystemService(AudioManager.class);
            focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).build();
            manager.requestAudioFocus(focus);
            manager.setMode(AudioManager.MODE_IN_COMMUNICATION);
        }
        return START_NOT_STICKY;
    }
    @Override public void onDestroy(){
        if(wake!=null&&wake.isHeld())wake.release();
        if(focus!=null){
            AudioManager manager=getSystemService(AudioManager.class);
            manager.abandonAudioFocusRequest(focus);
            manager.setMode(AudioManager.MODE_NORMAL);
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}
}
