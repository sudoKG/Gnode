package org.gnode.mobile;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.*;

public final class Update extends BroadcastReceiver {
    private static final int PERMISSION = 32;
    private static boolean installing;
    private static File apk(Context context) {
        return new File(context.getFilesDir(), "updates/verified.apk");
    }
    static void start(Main activity) {
        if (installing || !apk(activity).isFile()) return;
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:"+activity.getPackageName())), PERMISSION);
                return;
            }
            installing=true;
            new Thread(()->install(activity.getApplicationContext()),"gnode-update").start();
        } catch (RuntimeException e) {
            notice(activity,"Android cannot open the app installer.");
        }
    }
    static void resume(Main activity, int request) {
        if (request!=PERMISSION) return;
        if (activity.getPackageManager().canRequestPackageInstalls()) start(activity);
        else notice(activity,"Installation permission was declined.");
    }
    private static void notice(Context ctx, String message) {
        android.widget.Toast.makeText(ctx,message,android.widget.Toast.LENGTH_LONG).show();
    }
    private static void install(Context context) {
        PackageManager manager=context.getPackageManager();
        PackageInstaller installer=manager.getPackageInstaller();
        int id=-1;
        File file=apk(context);
        try {
            PackageInfo info=manager.getPackageArchiveInfo(file.getPath(),0);
            if (info==null || !context.getPackageName().equals(info.packageName) ||
                    info.versionCode<=manager.getPackageInfo(context.getPackageName(),0).versionCode)
                throw new IOException("Not a newer Gnode package");
            PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(context.getPackageName());
            id=installer.createSession(params);
            try (PackageInstaller.Session session=installer.openSession(id)) {
                try (InputStream in=new FileInputStream(file); OutputStream out=session.openWrite("base.apk",0,file.length())) {
                    byte[] buffer=new byte[65536];
                    for(int n;(n=in.read(buffer))>0;) out.write(buffer,0,n);
                    session.fsync(out);
                }
                int flags=PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT>=31) flags|=PendingIntent.FLAG_MUTABLE;
                PendingIntent reply=PendingIntent.getBroadcast(context,id,new Intent(context,Update.class),flags);
                session.commit(reply.getIntentSender());
            }
        } catch(Exception e) {
            if(id!=-1)try{installer.abandonSession(id);}catch(Exception ignored){}
            new android.os.Handler(context.getMainLooper()).post(()->{
                installing=false;
                notice(context,"Android could not install this update. Try again.");
            });
        } finally {file.delete();}
    }
    @Override public void onReceive(Context ctx,Intent intent) {
        int status=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if (status==PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm=intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if(confirm!=null)try {
                ctx.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            }catch(RuntimeException ignored){}
        }
        installing=false;
        if(status!=PackageInstaller.STATUS_SUCCESS)notice(ctx,"Update not installed. You can try again.");
    }
}
