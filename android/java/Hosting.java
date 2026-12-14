package org.gnode.mobile;

import android.app.*;
import android.os.IBinder;
import android.content.Intent;

public final class Hosting extends Service {
    private static final String CHANNEL="community";
    @Override public int onStartCommand(Intent intent,int flags,int id) {
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,
            "Community hosting",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Main.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle("gnode hosting is on")
            .setContentText("Tap to manage this phone’s shared Networks.")
            .setContentIntent(open).setOngoing(true).build();
        startForeground(41,n);
        return START_NOT_STICKY;
    }
    @Override public IBinder onBind(Intent intent){ return null; }
}
